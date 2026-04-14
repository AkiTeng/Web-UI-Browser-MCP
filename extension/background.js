const DEFAULT_STATE = {
  captureCurrentPageOnly: false,
  fullBrowserController: false,
  latestSelection: null,
  pageTheme: null,
  pickerActive: false,
  pickerTabId: null,
  pickerStartedAt: null,
  lastError: null,
  bridgeStatus: "disconnected",
  bridgeLastSyncAt: null,
  bridgeError: null,
};

const BRIDGE_URLS = [
  "http://127.0.0.1:48231/state",
  "http://localhost:48231/state",
];

const ACTIVE_DEBUGGER_SESSIONS = new Set();

function getStoredState() {
  return chrome.storage.local.get(DEFAULT_STATE).then((state) => ({
    ...DEFAULT_STATE,
    ...state,
  }));
}

async function patchStoredState(patch) {
  let nextState = {
    ...(await getStoredState()),
    ...patch,
  };

  const bridgePatch = await syncStateToBridge(nextState);
  nextState = {
    ...nextState,
    ...bridgePatch,
  };

  await chrome.storage.local.set(nextState);
  await broadcastState(nextState);
  return nextState;
}

async function broadcastState(state) {
  try {
    await chrome.runtime.sendMessage({
      type: "state:changed",
      state,
    });
  } catch {}
}

async function initializeDefaults() {
  const state = await getStoredState();
  await chrome.storage.local.set({
    ...state,
    ...(await syncStateToBridge(state)),
  });
}

async function syncStateToBridge(state) {
  for (const url of BRIDGE_URLS) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          source: "chrome-extension",
          state,
          syncedAt: new Date().toISOString(),
        }),
      });

      if (!response.ok) {
        throw new Error(`Bridge responded with ${response.status}`);
      }

      return {
        bridgeStatus: "connected",
        bridgeLastSyncAt: new Date().toISOString(),
        bridgeError: null,
      };
    } catch (error) {
      continue;
    }
  }

  return {
    bridgeStatus: "disconnected",
    bridgeLastSyncAt: null,
    bridgeError: "Local MCP bridge is not reachable on 127.0.0.1:48231.",
  };
}

async function disableFullBrowserController() {
  await stopPickerIfActive();
  await releaseAllDebuggerSessions();
  await chrome.permissions.remove({
    permissions: ["tabs"],
    origins: ["<all_urls>"],
  });

  return patchStoredState({
    fullBrowserController: false,
    lastError: null,
  });
}

async function stopPickerIfActive() {
  const state = await getStoredState();
  if (!state.pickerActive || !state.pickerTabId) {
    try {
      const tab = await getActiveInspectableTab();
      await cleanupPickerInTab(tab.id);
    } catch {}
    return state;
  }

  try {
    await chrome.tabs.sendMessage(state.pickerTabId, {
      type: "picker:stop",
    });
  } catch {}

  await cleanupPickerInTab(state.pickerTabId);

  return patchStoredState({
    pickerActive: false,
    pickerTabId: null,
    pickerStartedAt: null,
    lastError: null,
  });
}

async function setCaptureCurrentPageOnly(enabled) {
  const nextEnabled = Boolean(enabled);
  const state = await getStoredState();

  if (!nextEnabled && !state.fullBrowserController) {
    await stopPickerIfActive();
  }

  return patchStoredState({
    captureCurrentPageOnly: nextEnabled,
    lastError: null,
  });
}

async function setFullBrowserController(enabled) {
  if (!enabled) {
    return disableFullBrowserController();
  }

  await stopPickerIfActive();

  const permissionRequest = {
    permissions: ["tabs"],
    origins: ["<all_urls>"],
  };
  const alreadyGranted = await chrome.permissions.contains(permissionRequest);
  const granted = alreadyGranted || (await chrome.permissions.request(permissionRequest));

  if (!granted) {
    return patchStoredState({
      fullBrowserController: false,
      lastError: "Full browser controller permission was denied.",
    });
  }

  const nextState = await patchStoredState({
    fullBrowserController: true,
    lastError: null,
  });

  if (nextState.latestSelection?.tabId) {
    try {
      await ensureDebuggerSessionForTab(nextState.latestSelection.tabId);
    } catch (error) {
      return patchStoredState({
        fullBrowserController: true,
        lastError: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return nextState;
}

async function getActiveInspectableTab() {
  const [tab] = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });

  if (!tab?.id) {
    throw new Error("No active tab found.");
  }

  if (!tab.url || !/^https?:/i.test(tab.url)) {
    throw new Error("UI selection only works on regular http/https pages.");
  }

  return tab;
}

async function cleanupPickerInTab(tabId) {
  if (!tabId) {
    return;
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const OVERLAY_ATTR = "data-web-ui-extension-overlay";
        const HINT_ATTR = "data-web-ui-extension-hint";
        document.dispatchEvent(
          new CustomEvent("web-ui-extension:force-stop-picker", {
            detail: {
              reason: "stopped",
            },
          }),
        );
        document.querySelectorAll(`[${OVERLAY_ATTR}="1"], [${HINT_ATTR}="1"]`).forEach((node) => {
          node.remove();
        });
      },
    });
  } catch {}
}

async function inspectSelectionInTab(tabId, selectionContext) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    args: [selectionContext],
    func: (selectionContextValue) => {
      const SELECTED_ATTR = "data-web-ui-extension-selected";
      const SELECTION_ID_ATTR = "data-web-ui-selection-id";
      const INTERACTIVE_SELECTOR = [
        "button",
        "a[href]",
        "input",
        "textarea",
        "select",
        "[role='button']",
        "[role='switch']",
        "[role='tab']",
        "[role='menuitem']",
        "[tabindex]",
      ].join(", ");
      const selectionId = String(selectionContextValue?.selectionId || "").trim();
      const selectionSelector = selectionContextValue?.selector || null;
      const selectionTagName = String(selectionContextValue?.tagName || "").toLowerCase();
      const selectionTextPreview = String(selectionContextValue?.textPreview || "")
        .replace(/\s+/g, " ")
        .trim();
      const selectionRect = selectionContextValue?.rect || null;

      const normalizeText = (value) =>
        String(value || "")
          .replace(/\s+/g, " ")
          .trim()
          .toLowerCase();

      const matchesSelectionShape = (element) => {
        if (!(element instanceof Element)) {
          return false;
        }

        if (selectionTagName && element.tagName.toLowerCase() !== selectionTagName) {
          return false;
        }

        if (selectionTextPreview) {
          const elementText = normalizeText(element.innerText || element.textContent || "");
          const textNeedle = normalizeText(selectionTextPreview).slice(0, 80);
          if (textNeedle && !elementText.includes(textNeedle.slice(0, Math.min(textNeedle.length, 24)))) {
            return false;
          }
        }

        return true;
      };

      const findTarget = () => {
        if (selectionId) {
          try {
            const bySelectionId = document.querySelector(
              `[${SELECTION_ID_ATTR}="${CSS.escape(selectionId)}"]`,
            );
            if (bySelectionId instanceof Element) {
              return bySelectionId;
            }
          } catch {}
        }

        const marked = document.querySelector(`[${SELECTED_ATTR}="1"]`);
        if (marked instanceof Element) {
          return marked;
        }

        if (selectionSelector) {
          try {
            const queried = document.querySelector(selectionSelector);
            if (queried instanceof Element) {
              return queried;
            }
          } catch {}
        }

        if (selectionRect) {
          const centerX = selectionRect.x - window.scrollX + selectionRect.width / 2;
          const centerY = selectionRect.y - window.scrollY + selectionRect.height / 2;
          const hit = document.elementFromPoint(centerX, centerY);
          let current = hit instanceof Element ? hit : null;
          for (let index = 0; index < 8 && current; index += 1) {
            if (matchesSelectionShape(current)) {
              return current;
            }
            current = current.parentElement;
          }
        }

        const candidates = Array.from(document.querySelectorAll(selectionTagName || "*"))
          .filter((element) => matchesSelectionShape(element))
          .slice(0, 120);

        if (!candidates.length) {
          return null;
        }

        if (!selectionRect) {
          return candidates[0];
        }

        const targetCenterX = selectionRect.x + selectionRect.width / 2;
        const targetCenterY = selectionRect.y + selectionRect.height / 2;

        candidates.sort((left, right) => {
          const leftRect = left.getBoundingClientRect();
          const rightRect = right.getBoundingClientRect();
          const leftDx = window.scrollX + leftRect.left + leftRect.width / 2 - targetCenterX;
          const leftDy = window.scrollY + leftRect.top + leftRect.height / 2 - targetCenterY;
          const rightDx = window.scrollX + rightRect.left + rightRect.width / 2 - targetCenterX;
          const rightDy = window.scrollY + rightRect.top + rightRect.height / 2 - targetCenterY;
          return leftDx * leftDx + leftDy * leftDy - (rightDx * rightDx + rightDy * rightDy);
        });

        return candidates[0] || null;
      };

      const target = findTarget();

      if (!(target instanceof Element)) {
        return {
          error: "Selected element is no longer available on the page. Re-select it and try again.",
        };
      }

      const bodyStyle = getComputedStyle(document.body || document.documentElement);
      const computed = getComputedStyle(target);
      const computedStyles = {};
      for (const name of computed) {
        computedStyles[name] = computed.getPropertyValue(name);
      }

      const rect = target.getBoundingClientRect();
      const attrs = {};
      for (const attribute of Array.from(target.attributes)) {
        attrs[attribute.name] = attribute.value;
      }

      const eventAttributes = {};
      for (const [name, value] of Object.entries(attrs)) {
        if (name.startsWith("on")) {
          eventAttributes[name] = value;
        }
      }

      const stateAttributes = {};
      for (const [name, value] of Object.entries(attrs)) {
        if (
          name.startsWith("aria-") ||
          name.startsWith("data-") ||
          name === "disabled" ||
          name === "readonly"
        ) {
          stateAttributes[name] = value;
        }
      }

      const pick = (...keys) =>
        Object.fromEntries(keys.map((key) => [key, computedStyles[key] || ""]));

      const normalizeStandaloneFontFamily = (value) => {
        const normalized = String(value || "").trim();
        if (!normalized) {
          return normalized;
        }

        if (/\binter\b/i.test(normalized)) {
          return '"Inter", Inter, inter, system-ui, sans-serif';
        }

        return normalized;
      };

      const buildInlineStyledClone = (sourceRoot) => {
        const cloneRoot = sourceRoot.cloneNode(true);
        const sourceNodes = [sourceRoot, ...Array.from(sourceRoot.querySelectorAll("*"))];
        const cloneNodes = [cloneRoot, ...Array.from(cloneRoot.querySelectorAll("*"))];
        const pseudoStyles = [];
        const typographyPseudoProperties = [
          "color",
          "font-family",
          "font-size",
          "font-style",
          "font-weight",
          "letter-spacing",
          "line-height",
          "opacity",
          "text-align",
          "text-transform",
          "-webkit-text-fill-color",
        ];
        const decorativePseudoProperties = [
          "content",
          "display",
          "position",
          "top",
          "right",
          "bottom",
          "left",
          "width",
          "height",
          "margin",
          "padding",
          "color",
          "background",
          "background-color",
          "border",
          "border-radius",
          "box-shadow",
          "font-family",
          "font-size",
          "font-style",
          "font-weight",
          "letter-spacing",
          "line-height",
          "opacity",
          "transform",
          "white-space",
        ];
        const buildPseudoDeclarations = (style, properties, extraCondition = null) => {
          const declarations = {};
          for (const property of properties) {
            let value = style.getPropertyValue(property);
            if (!value) {
              continue;
            }
            if (property === "font-family") {
              value = normalizeStandaloneFontFamily(value);
            }
            declarations[property] = value;
          }

          if (typeof extraCondition === "function" && !extraCondition(declarations)) {
            return null;
          }

          return Object.keys(declarations).length ? declarations : null;
        };

        sourceNodes.forEach((sourceNode, index) => {
          const cloneNode = cloneNodes[index];
          if (!(sourceNode instanceof Element) || !(cloneNode instanceof Element)) {
            return;
          }

          const style = getComputedStyle(sourceNode);
          const declarations = [];
          for (const property of style) {
            if (property.startsWith("--")) {
              continue;
            }
            let value = style.getPropertyValue(property);
            if (!value) {
              continue;
            }
            if (property === "font-family") {
              value = normalizeStandaloneFontFamily(value);
            }
            declarations.push(`${property}: ${value};`);
          }

          cloneNode.setAttribute("style", declarations.join(" "));
          cloneNode.setAttribute("data-web-ui-capture-node", String(index));
          cloneNode.removeAttribute(SELECTED_ATTR);
          cloneNode.removeAttribute(SELECTION_ID_ATTR);

          if (sourceNode instanceof HTMLTextAreaElement && cloneNode instanceof HTMLTextAreaElement) {
            cloneNode.textContent = sourceNode.value;
          }

          if (sourceNode instanceof HTMLInputElement && cloneNode instanceof HTMLInputElement) {
            cloneNode.setAttribute("value", sourceNode.value);
            if (sourceNode.checked) {
              cloneNode.setAttribute("checked", "");
            } else {
              cloneNode.removeAttribute("checked");
            }
          }

          if (sourceNode instanceof HTMLSelectElement && cloneNode instanceof HTMLSelectElement) {
            Array.from(cloneNode.options).forEach((option, optionIndex) => {
              option.selected = sourceNode.options[optionIndex]?.selected || false;
            });
          }

          if (
            (sourceNode instanceof HTMLInputElement || sourceNode instanceof HTMLTextAreaElement) &&
            sourceNode.getAttribute("placeholder")
          ) {
            const placeholderStyle = getComputedStyle(sourceNode, "::placeholder");
            const placeholderDeclarations = buildPseudoDeclarations(
              placeholderStyle,
              typographyPseudoProperties,
              (entries) =>
                Object.entries(entries).some(
                  ([property, value]) =>
                    value &&
                    value !== "normal" &&
                    value !== "none" &&
                    !(property === "opacity" && value === "1"),
                ),
            );

            if (placeholderDeclarations) {
              pseudoStyles.push({
                nodeIndex: index,
                pseudo: "::placeholder",
                declarations: placeholderDeclarations,
              });
            }
          }

          for (const pseudo of ["::before", "::after"]) {
            const pseudoStyle = getComputedStyle(sourceNode, pseudo);
            const pseudoDeclarations = buildPseudoDeclarations(
              pseudoStyle,
              decorativePseudoProperties,
              (entries) => {
                const content = String(entries.content || "").trim();
                return content && content !== "none" && content !== "normal";
              },
            );

            if (pseudoDeclarations) {
              pseudoStyles.push({
                nodeIndex: index,
                pseudo,
                declarations: pseudoDeclarations,
              });
            }
          }
        });

        return {
          cloneRoot,
          pseudoStyles,
          sourceNodes,
        };
      };

      const resolveUrl = (value) => {
        if (!value) {
          return null;
        }
        try {
          return new URL(value, location.href).href;
        } catch {
          return null;
        }
      };

      const extractCssUrls = (value) => {
        if (!value || value === "none") {
          return [];
        }
        const matches = Array.from(String(value).matchAll(/url\((['"]?)(.*?)\1\)/g));
        return matches
          .map((match) => resolveUrl(match[2]))
          .filter(Boolean);
      };

      const buildSelector = (element) => {
        if (!(element instanceof Element)) return null;
        const parts = [];
        let current = element;
        while (current && current.nodeType === Node.ELEMENT_NODE && current !== target.parentElement) {
          let part = current.tagName.toLowerCase();
          if (current.id) {
            part += `#${CSS.escape(current.id)}`;
            parts.unshift(part);
            break;
          }
          const classNames = Array.from(current.classList).slice(0, 2);
          if (classNames.length) {
            part += classNames.map((name) => `.${CSS.escape(name)}`).join("");
          }
          const parent = current.parentElement;
          if (parent) {
            const siblings = Array.from(parent.children).filter(
              (child) => child.tagName === current.tagName,
            );
            if (siblings.length > 1) {
              part += `:nth-of-type(${siblings.indexOf(current) + 1})`;
            }
          }
          parts.unshift(part);
          current = current.parentElement;
        }
        return parts.join(" > ");
      };

      const summarizeInteractionKind = (element) => {
        const tag = element.tagName.toLowerCase();
        const role = (element.getAttribute("role") || "").toLowerCase();
        const type = (element.getAttribute("type") || "").toLowerCase();
        if (tag === "textarea" || (tag === "input" && !["checkbox", "radio", "button", "submit"].includes(type))) {
          return "input";
        }
        if (tag === "a") {
          return "navigate";
        }
        if (role === "switch" || type === "checkbox" || type === "radio") {
          return "toggle";
        }
        if (element.hasAttribute("aria-haspopup") || element.getAttribute("data-state")) {
          return "expand";
        }
        return "click";
      };

      const extractFrameworkHandlerHints = (element) => {
        const handlers = new Set();
        try {
          for (const key of Object.getOwnPropertyNames(element)) {
            if (!/^__(reactProps|reactEventHandlers)\$/.test(key)) {
              continue;
            }
            const props = element[key];
            if (!props || typeof props !== "object") {
              continue;
            }
            for (const propName of Object.keys(props)) {
              if (/^on[A-Z]/.test(propName) && typeof props[propName] === "function") {
                handlers.add(propName);
              }
            }
          }
        } catch {}
        return Array.from(handlers).sort();
      };

      const inferStaticInteractions = (element, elementStyle, elementAttrs, frameworkHandlers) => {
        const triggers = new Set();
        const evidence = [];
        const role = (element.getAttribute("role") || "").toLowerCase();
        const tag = element.tagName.toLowerCase();
        const type = (element.getAttribute("type") || "").toLowerCase();
        const ariaControls = element.getAttribute("aria-controls") || "";
        const controlledTarget = ariaControls ? document.getElementById(ariaControls) : null;

        const addTrigger = (name, reason) => {
          triggers.add(name);
          if (reason) {
            evidence.push(reason);
          }
        };

        if (
          tag === "textarea" ||
          tag === "select" ||
          element.hasAttribute("contenteditable") ||
          (tag === "input" &&
            !["button", "submit", "reset", "checkbox", "radio", "range", "file"].includes(type))
        ) {
          addTrigger("focus", "editable field");
          addTrigger("input", "editable field");
        }

        if (
          tag === "button" ||
          tag === "summary" ||
          tag === "a" ||
          role === "button" ||
          role === "tab" ||
          role === "switch" ||
          element.hasAttribute("aria-controls") ||
          element.hasAttribute("aria-haspopup") ||
          elementStyle.cursor === "pointer"
        ) {
          addTrigger("click", "clickable semantics");
        }

        if (
          element.hasAttribute("aria-haspopup") ||
          frameworkHandlers.some((name) => /on(MouseEnter|MouseOver|PointerEnter|PointerOver)/.test(name))
        ) {
          addTrigger("hover", "hover-capable trigger");
        }

        if (
          frameworkHandlers.some((name) => /on(PointerDown|MouseDown|TouchStart|ContextMenu)/.test(name)) ||
          elementAttrs["data-long-press"] !== undefined ||
          elementAttrs["data-pressable"] !== undefined
        ) {
          addTrigger("longpress", "press-style handlers detected");
        }

        if (
          tag === "input" &&
          ["range", "color"].includes(type)
        ) {
          addTrigger("drag", "drag-like input");
        }

        const controlledState = controlledTarget instanceof Element
          ? {
              id: controlledTarget.id || null,
              tagName: controlledTarget.tagName.toLowerCase(),
              role: controlledTarget.getAttribute("role") || null,
              hidden:
                controlledTarget.hasAttribute("hidden") ||
                getComputedStyle(controlledTarget).display === "none" ||
                getComputedStyle(controlledTarget).visibility === "hidden",
              selector: buildSelector(controlledTarget),
            }
          : null;

        return {
          triggerCandidates: Array.from(triggers),
          evidence,
          frameworkHandlers,
          controlledTarget: controlledState,
        };
      };

      const interactiveCandidates = [
        ...(target.matches(INTERACTIVE_SELECTOR) ? [target] : []),
        ...Array.from(target.querySelectorAll(INTERACTIVE_SELECTOR)),
      ];

      const interactiveElements = interactiveCandidates
        .filter((element, index, array) => element instanceof Element && array.indexOf(element) === index)
        .slice(0, 24)
        .map((element, index) => {
          const elementStyle = getComputedStyle(element);
          const elementRect = element.getBoundingClientRect();
          const elementAttrs = {};
          for (const attribute of Array.from(element.attributes)) {
            elementAttrs[attribute.name] = attribute.value;
          }

          const frameworkHandlers = extractFrameworkHandlerHints(element);
          const exposedInteractions = inferStaticInteractions(
            element,
            elementStyle,
            elementAttrs,
            frameworkHandlers,
          );

          return {
            index,
            kind: summarizeInteractionKind(element),
            selector: buildSelector(element),
            tagName: element.tagName.toLowerCase(),
            role: element.getAttribute("role") || null,
            type: element.getAttribute("type") || null,
            text: (element.innerText || element.textContent || "").trim().slice(0, 300),
            ariaLabel: element.getAttribute("aria-label") || null,
            placeholder: element.getAttribute("placeholder") || null,
            href: element.getAttribute("href") || null,
            disabled: element.hasAttribute("disabled"),
            tabIndex: element.tabIndex,
            state: {
              ariaExpanded: element.getAttribute("aria-expanded"),
              ariaPressed: element.getAttribute("aria-pressed"),
              ariaSelected: element.getAttribute("aria-selected"),
              dataState: element.getAttribute("data-state"),
            },
            exposedInteractions,
            attributes: elementAttrs,
            classes: Array.from(element.classList),
            rectViewport: {
              x: elementRect.left,
              y: elementRect.top,
              width: elementRect.width,
              height: elementRect.height,
            },
            style: {
              cursor: elementStyle.cursor,
              color: elementStyle.color,
              backgroundColor: elementStyle.backgroundColor,
              borderRadius: elementStyle.borderRadius,
              border: elementStyle.border,
              boxShadow: elementStyle.boxShadow,
            },
          };
        });

      const interactionKinds = Array.from(new Set(interactiveElements.map((item) => item.kind)));
      const { cloneRoot: standaloneClone, pseudoStyles, sourceNodes } = buildInlineStyledClone(target);
      const standaloneHtml = standaloneClone.outerHTML;

      const normalizeFontFamilyValue = (value) =>
        String(value || "")
          .split(",")
          .map((item) => item.trim().replace(/^['"]|['"]$/g, "").toLowerCase())
          .filter(Boolean);

      const usedFontFamilies = new Set();
      sourceNodes.forEach((node) => {
        if (!(node instanceof Element)) {
          return;
        }
        normalizeFontFamilyValue(getComputedStyle(node).fontFamily).forEach((family) => {
          usedFontFamilies.add(family);
        });
      });

      const fontFaces = [];
      const seenFontFaces = new Set();
      const walkCssRules = (rules, visitor) => {
        for (const rule of Array.from(rules || [])) {
          visitor(rule);
          if ("cssRules" in rule && rule.cssRules) {
            try {
              walkCssRules(rule.cssRules, visitor);
            } catch {}
          }
        }
      };

      Array.from(document.styleSheets || []).forEach((styleSheet) => {
        let rules;
        try {
          rules = styleSheet.cssRules;
        } catch {
          return;
        }

        walkCssRules(rules, (rule) => {
          if (!(rule instanceof CSSFontFaceRule)) {
            return;
          }

          const familyRaw = rule.style.getPropertyValue("font-family");
          const normalizedFamilies = normalizeFontFamilyValue(familyRaw);
          if (!normalizedFamilies.some((family) => usedFontFamilies.has(family))) {
            return;
          }

          const src = rule.style.getPropertyValue("src");
          const urls = extractCssUrls(src);
          if (!urls.length) {
            return;
          }

          const fontFace = {
            family: familyRaw,
            weight: rule.style.getPropertyValue("font-weight") || "400",
            style: rule.style.getPropertyValue("font-style") || "normal",
            stretch: rule.style.getPropertyValue("font-stretch") || "",
            display: rule.style.getPropertyValue("font-display") || "swap",
            srcUrls: urls,
          };

          const key = JSON.stringify(fontFace);
          if (seenFontFaces.has(key)) {
            return;
          }

          seenFontFaces.add(key);
          fontFaces.push(fontFace);
        });
      });

      const standaloneDocument = [
        "<!doctype html>",
        "<html>",
        "<head>",
        '<meta charset="UTF-8" />',
        '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
        `<title>${document.title} - Captured Component</title>`,
        "<style>",
        `html, body { margin: 0; padding: 0; background: ${bodyStyle.backgroundColor || "#ffffff"}; font-family: ${bodyStyle.fontFamily || "sans-serif"}; }`,
        "body { padding: 24px; }",
        ".capture-root { display: inline-block; }",
        "</style>",
        "</head>",
        "<body>",
        `<div class="capture-root">${standaloneHtml}</div>`,
        "</body>",
        "</html>",
      ].join("");

      const allNodes = [target, ...Array.from(target.querySelectorAll("*")).slice(0, 240)];
      const externalResourceMap = new Map();
      const inlineSvgs = [];
      const inlineSvgSeen = new Set();

      const pushExternalResource = (resource) => {
        if (!resource?.url) {
          return;
        }
        const key = `${resource.kind}:${resource.url}`;
        if (!externalResourceMap.has(key)) {
          externalResourceMap.set(key, resource);
        }
      };

      const faviconNode = document.querySelector("link[rel*='icon']");
      const faviconUrl = resolveUrl(faviconNode?.href || null);
      if (faviconUrl) {
        pushExternalResource({
          kind: "favicon",
          url: faviconUrl,
          selector: "link[rel*=icon]",
          tagName: "link",
          fileHint: "favicon",
        });
      }

      fontFaces.forEach((fontFace, index) => {
        fontFace.srcUrls.forEach((url, urlIndex) => {
          pushExternalResource({
            kind: "font",
            url,
            selector: "@font-face",
            tagName: "style",
            fileHint: `${fontFace.family}-${fontFace.weight}-${fontFace.style}-${index + 1}-${urlIndex + 1}`,
          });
        });
      });

      allNodes.forEach((node, index) => {
        if (!(node instanceof Element)) {
          return;
        }

        const nodeSelector = buildSelector(node);
        const nodeStyle = getComputedStyle(node);

        if (node instanceof HTMLImageElement) {
          pushExternalResource({
            kind: "image",
            url: resolveUrl(node.currentSrc || node.src || ""),
            selector: nodeSelector,
            tagName: "img",
            fileHint: node.getAttribute("alt") || node.getAttribute("aria-label") || `image-${index + 1}`,
          });
        }

        if (node instanceof SVGSVGElement) {
          const signature = node.outerHTML.slice(0, 400);
          if (!inlineSvgSeen.has(signature)) {
            inlineSvgSeen.add(signature);
            inlineSvgs.push({
              kind: "inline-svg",
              selector: nodeSelector,
              fileHint:
                node.getAttribute("aria-label") ||
                node.getAttribute("data-testid") ||
                `inline-svg-${inlineSvgs.length + 1}`,
              content: node.outerHTML,
            });
          }
        }

        for (const property of [
          "background-image",
          "mask-image",
          "-webkit-mask-image",
          "border-image-source",
          "content",
          "list-style-image",
        ]) {
          const urls = extractCssUrls(nodeStyle.getPropertyValue(property));
          urls.forEach((url, urlIndex) => {
            pushExternalResource({
              kind: property.includes("mask") ? "mask-image" : "style-image",
              url,
              selector: nodeSelector,
              tagName: node.tagName.toLowerCase(),
              cssProperty: property,
              fileHint: `${property.replace(/[^a-z0-9]+/gi, "-")}-${index + 1}-${urlIndex + 1}`,
            });
          });
        }
      });

      return {
        tagName: target.tagName.toLowerCase(),
        className: target.className || "",
        classes: Array.from(target.classList),
        attributes: attrs,
        stateAttributes,
        eventAttributes,
        outerHTML: target.outerHTML,
        standaloneHTML: standaloneHtml,
        standaloneDocument,
        innerText: (target.innerText || "").trim(),
        childElementCount: target.childElementCount,
        devicePixelRatio: window.devicePixelRatio || 1,
        rectViewport: {
          x: rect.left,
          y: rect.top,
          width: rect.width,
          height: rect.height,
        },
        rectPage: {
          x: window.scrollX + rect.left,
          y: window.scrollY + rect.top,
          width: rect.width,
          height: rect.height,
        },
        styleSummary: {
          layout: pick(
            "display",
            "position",
            "overflow",
            "flex-direction",
            "align-items",
            "justify-content",
            "gap",
            "grid-template-columns",
            "grid-template-rows",
          ),
          sizing: pick(
            "width",
            "height",
            "min-width",
            "min-height",
            "max-width",
            "max-height",
            "box-sizing",
          ),
          spacing: pick(
            "padding-top",
            "padding-right",
            "padding-bottom",
            "padding-left",
            "margin-top",
            "margin-right",
            "margin-bottom",
            "margin-left",
          ),
          typography: pick(
            "font-family",
            "font-size",
            "font-weight",
            "line-height",
            "letter-spacing",
            "text-align",
            "color",
            "text-transform",
          ),
          appearance: pick(
            "background",
            "background-color",
            "background-image",
            "border",
            "border-radius",
            "box-shadow",
            "opacity",
            "backdrop-filter",
            "filter",
          ),
        },
        interactionSummary: {
          rootCursor: computedStyles.cursor || "",
          interactiveDescendantCount: interactiveElements.length,
          interactionKinds,
          hasInlineHandlers: Object.keys(eventAttributes).length > 0,
        },
        interactiveElements,
        resources: {
          external: Array.from(externalResourceMap.values()).slice(0, 48),
          inlineSvgs: inlineSvgs.slice(0, 32),
        },
        fontFaces,
        pseudoStyles,
        computedStyles,
      };
    },
  });

  return results?.[0]?.result || null;
}

const DEBUGGER_PROTOCOL_VERSION = "1.3";
const DEBUGGER_POINTER_STATE = new Map();

function waitForDelay(delayMs) {
  return new Promise((resolve) => {
    globalThis.setTimeout(resolve, delayMs);
  });
}

function getDebuggerTarget(tabId) {
  return { tabId };
}

function parseComparableUrl(value) {
  try {
    return new URL(String(value || ""));
  } catch {
    return null;
  }
}

function hasFullNavigation(beforeUrl, afterUrl) {
  const beforeParsed = parseComparableUrl(beforeUrl);
  const afterParsed = parseComparableUrl(afterUrl);
  if (!beforeParsed || !afterParsed) {
    return false;
  }
  return (
    beforeParsed.origin !== afterParsed.origin ||
    beforeParsed.pathname !== afterParsed.pathname ||
    beforeParsed.search !== afterParsed.search
  );
}

function clampToViewportPoint(rect) {
  const x = Number(rect?.x || 0);
  const y = Number(rect?.y || 0);
  const width = Number(rect?.width || 0);
  const height = Number(rect?.height || 0);

  return {
    x: Math.max(2, Math.round(x + Math.max(1, Math.min(width / 2, Math.max(width - 2, 1))))),
    y: Math.max(2, Math.round(y + Math.max(1, Math.min(height / 2, Math.max(height - 2, 1))))),
  };
}

function buildHoverApproachPoint(rect) {
  const center = clampToViewportPoint(rect);
  const rectX = Number(rect?.x || 0);
  const rectY = Number(rect?.y || 0);
  const rectWidth = Number(rect?.width || 0);
  const rectHeight = Number(rect?.height || 0);

  return {
    x: Math.max(2, Math.round(Math.min(center.x - 10, rectX + Math.max(rectWidth * 0.2, 2)))),
    y: Math.max(2, Math.round(Math.min(center.y - 10, rectY + Math.max(rectHeight * 0.2, 2)))),
  };
}

function getCurrentPointerPoint(tabId) {
  return DEBUGGER_POINTER_STATE.get(tabId) || { x: 4, y: 4 };
}

async function sendDebuggerCommand(tabId, method, params = {}) {
  return await new Promise((resolve, reject) => {
    chrome.debugger.sendCommand(getDebuggerTarget(tabId), method, params, (result) => {
      const runtimeError = chrome.runtime.lastError;
      if (runtimeError) {
        reject(new Error(runtimeError.message));
        return;
      }
      resolve(result);
    });
  });
}

async function attachDebuggerToTab(tabId) {
  if (ACTIVE_DEBUGGER_SESSIONS.has(tabId)) {
    return {
      attachedNow: false,
      reused: true,
    };
  }

  await new Promise((resolve, reject) => {
    chrome.debugger.attach(getDebuggerTarget(tabId), DEBUGGER_PROTOCOL_VERSION, () => {
      const runtimeError = chrome.runtime.lastError;
      if (runtimeError) {
        reject(new Error(runtimeError.message));
        return;
      }
      resolve();
    });
  });

  await sendDebuggerCommand(tabId, "Page.enable");
  await sendDebuggerCommand(tabId, "Runtime.enable");
  ACTIVE_DEBUGGER_SESSIONS.add(tabId);

  return {
    attachedNow: true,
    reused: false,
  };
}

async function detachDebuggerFromTab(tabId) {
  DEBUGGER_POINTER_STATE.delete(tabId);
  ACTIVE_DEBUGGER_SESSIONS.delete(tabId);
  await new Promise((resolve) => {
    chrome.debugger.detach(getDebuggerTarget(tabId), () => {
      resolve();
    });
  });
}

async function ensureDebuggerSessionForTab(tabId) {
  return await attachDebuggerToTab(tabId);
}

async function releaseDebuggerSessionForTab(tabId) {
  if (!ACTIVE_DEBUGGER_SESSIONS.has(tabId)) {
    DEBUGGER_POINTER_STATE.delete(tabId);
    return;
  }

  try {
    await detachDebuggerFromTab(tabId);
  } catch {}
}

async function releaseAllDebuggerSessions() {
  const tabIds = Array.from(ACTIVE_DEBUGGER_SESSIONS.values());
  for (const tabId of tabIds) {
    await releaseDebuggerSessionForTab(tabId);
  }
}

async function dispatchDebuggerMouseMove(tabId, point, buttons = 0) {
  const nextPoint = {
    x: Math.max(1, Math.round(Number(point?.x || 0))),
    y: Math.max(1, Math.round(Number(point?.y || 0))),
  };
  await sendDebuggerCommand(tabId, "Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: nextPoint.x,
    y: nextPoint.y,
    button: "none",
    buttons,
    pointerType: "mouse",
  });
  DEBUGGER_POINTER_STATE.set(tabId, nextPoint);
}

async function dispatchDebuggerMousePressed(tabId, point) {
  const nextPoint = {
    x: Math.max(1, Math.round(Number(point?.x || 0))),
    y: Math.max(1, Math.round(Number(point?.y || 0))),
  };
  await sendDebuggerCommand(tabId, "Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: nextPoint.x,
    y: nextPoint.y,
    button: "left",
    buttons: 1,
    clickCount: 1,
    pointerType: "mouse",
  });
  DEBUGGER_POINTER_STATE.set(tabId, nextPoint);
}

async function dispatchDebuggerMouseReleased(tabId, point) {
  const nextPoint = {
    x: Math.max(1, Math.round(Number(point?.x || 0))),
    y: Math.max(1, Math.round(Number(point?.y || 0))),
  };
  await sendDebuggerCommand(tabId, "Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: nextPoint.x,
    y: nextPoint.y,
    button: "left",
    buttons: 0,
    clickCount: 1,
    pointerType: "mouse",
  });
  DEBUGGER_POINTER_STATE.set(tabId, nextPoint);
}

async function dispatchDebuggerEscape(tabId) {
  const params = {
    key: "Escape",
    code: "Escape",
    windowsVirtualKeyCode: 27,
    nativeVirtualKeyCode: 27,
  };
  await sendDebuggerCommand(tabId, "Input.dispatchKeyEvent", {
    ...params,
    type: "rawKeyDown",
  });
  await sendDebuggerCommand(tabId, "Input.dispatchKeyEvent", {
    ...params,
    type: "keyUp",
  });
}

async function performTrustedHover(tabId, rect) {
  const approachPoint = buildHoverApproachPoint(rect);
  const centerPoint = clampToViewportPoint(rect);
  await dispatchDebuggerMouseMove(tabId, approachPoint, 0);
  await waitForDelay(28);
  await dispatchDebuggerMouseMove(tabId, centerPoint, 0);
}

async function performTrustedClick(tabId, rect) {
  const centerPoint = clampToViewportPoint(rect);
  await performTrustedHover(tabId, rect);
  await waitForDelay(32);
  await dispatchDebuggerMousePressed(tabId, centerPoint);
  await waitForDelay(46);
  await dispatchDebuggerMouseReleased(tabId, centerPoint);
}

async function performTrustedFocus(tabId, rect) {
  await performTrustedClick(tabId, rect);
}

async function beginTrustedLongPress(tabId, rect) {
  const centerPoint = clampToViewportPoint(rect);
  await performTrustedHover(tabId, rect);
  await waitForDelay(32);
  await dispatchDebuggerMousePressed(tabId, centerPoint);
  await waitForDelay(640);
  return centerPoint;
}

async function insertTrustedText(tabId, text) {
  await sendDebuggerCommand(tabId, "Input.insertText", {
    text: String(text || ""),
  });
}

async function resetDebuggerSurface(tabId) {
  try {
    await dispatchDebuggerMouseReleased(tabId, getCurrentPointerPoint(tabId));
  } catch {}
  try {
    await dispatchDebuggerEscape(tabId);
  } catch {}
  await waitForDelay(90);
  try {
    await dispatchDebuggerMouseMove(tabId, { x: 4, y: 4 }, 0);
  } catch {}
  await waitForDelay(80);
}

function buildProbeSampleValue(restoreState) {
  const elementKind = String(restoreState?.elementKind || "");
  const inputType = String(restoreState?.inputType || "").toLowerCase();

  if (elementKind === "select") {
    return "";
  }

  if (inputType === "number" || inputType === "range") {
    return "1";
  }

  if (inputType === "email") {
    return "a";
  }

  return "a";
}

async function callPageProbeRuntime(tabId, operation, selectionContext, options = {}) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    args: [operation, selectionContext, options],
    func: function pageProbeRuntime(operationName, selectionContextValue, optionsValue) {
      try {
        const options = optionsValue || {};
        const SELECTED_ATTR = "data-web-ui-extension-selected";
        const SELECTION_ID_ATTR = "data-web-ui-selection-id";
        const INTERACTIVE_SELECTOR = [
          "button",
          "a[href]",
          "input",
          "textarea",
          "select",
          "[role='button']",
          "[role='switch']",
          "[role='tab']",
          "[role='menuitem']",
          "[aria-haspopup]",
          "[aria-controls]",
          "[tabindex]",
        ].join(", ");
        const selectionId = String(selectionContextValue?.selectionId || "").trim();
        const selectionSelector = selectionContextValue?.selector || null;
        const selectionTagName = String(selectionContextValue?.tagName || "").toLowerCase();
        const selectionTextPreview = String(selectionContextValue?.textPreview || "")
          .replace(/\s+/g, " ")
          .trim();
        const selectionRect = selectionContextValue?.rect || null;

        const normalizeText = (value) =>
          String(value || "")
            .replace(/\s+/g, " ")
            .trim()
            .toLowerCase();

        const matchesSelectionShape = (element) => {
          if (!(element instanceof Element)) {
            return false;
          }

          if (selectionTagName && element.tagName.toLowerCase() !== selectionTagName) {
            return false;
          }

          if (selectionTextPreview) {
            const elementText = normalizeText(element.innerText || element.textContent || "");
            const textNeedle = normalizeText(selectionTextPreview).slice(0, 80);
            if (
              textNeedle &&
              !elementText.includes(textNeedle.slice(0, Math.min(textNeedle.length, 24)))
            ) {
              return false;
            }
          }

          return true;
        };

        const findTarget = () => {
          if (selectionId) {
            try {
              const bySelectionId = document.querySelector(
                `[${SELECTION_ID_ATTR}="${CSS.escape(selectionId)}"]`,
              );
              if (bySelectionId instanceof Element) {
                return bySelectionId;
              }
            } catch {}
          }

          const marked = document.querySelector(`[${SELECTED_ATTR}="1"]`);
          if (marked instanceof Element) {
            return marked;
          }

          if (selectionSelector) {
            try {
              const queried = document.querySelector(selectionSelector);
              if (queried instanceof Element) {
                return queried;
              }
            } catch {}
          }

          if (selectionRect) {
            const centerX = selectionRect.x - window.scrollX + selectionRect.width / 2;
            const centerY = selectionRect.y - window.scrollY + selectionRect.height / 2;
            const hit = document.elementFromPoint(centerX, centerY);
            let current = hit instanceof Element ? hit : null;
            for (let index = 0; index < 8 && current; index += 1) {
              if (matchesSelectionShape(current)) {
                return current;
              }
              current = current.parentElement;
            }
          }

          const candidates = Array.from(document.querySelectorAll(selectionTagName || "*"))
            .filter((element) => matchesSelectionShape(element))
            .slice(0, 120);

          return candidates[0] || null;
        };

        const target = findTarget();
        if (!(target instanceof Element)) {
          return {
            error: "Selected element is no longer available on the page. Re-select it and try again.",
            phase: operationName,
          };
        }

        const serializeRect = (rect) => ({
          x: rect.left,
          y: rect.top,
          width: rect.width,
          height: rect.height,
        });

        const relativeRectFrom = (rect, originRect) => ({
          x: rect.left - originRect.left,
          y: rect.top - originRect.top,
          width: rect.width,
          height: rect.height,
        });

        const targetNodes = [target, ...Array.from(target.querySelectorAll("*"))];
        const nodeIndexMap = new Map(targetNodes.map((node, index) => [node, index]));

        const buildSelector = (element) => {
          if (!(element instanceof Element)) return null;
          const parts = [];
          let current = element;
          while (current && current.nodeType === Node.ELEMENT_NODE && current !== target.parentElement) {
            let part = current.tagName.toLowerCase();
            if (current.id) {
              part += `#${CSS.escape(current.id)}`;
              parts.unshift(part);
              break;
            }
            const classNames = Array.from(current.classList).slice(0, 2);
            if (classNames.length) {
              part += classNames.map((name) => `.${CSS.escape(name)}`).join("");
            }
            const parent = current.parentElement;
            if (parent) {
              const siblings = Array.from(parent.children).filter(
                (child) => child.tagName === current.tagName,
              );
              if (siblings.length > 1) {
                part += `:nth-of-type(${siblings.indexOf(current) + 1})`;
              }
            }
            parts.unshift(part);
            current = current.parentElement;
          }
          return parts.join(" > ");
        };

        const normalizeStandaloneFontFamily = (value) => {
          const normalized = String(value || "").trim();
          if (!normalized) {
            return normalized;
          }

          if (/\binter\b/i.test(normalized)) {
            return '"Inter", Inter, inter, system-ui, sans-serif';
          }

          return normalized;
        };

        const buildInlineStyledClone = (sourceRoot) => {
          const cloneRoot = sourceRoot.cloneNode(true);
          const sourceNodes = [sourceRoot, ...Array.from(sourceRoot.querySelectorAll("*"))];
          const cloneNodes = [cloneRoot, ...Array.from(cloneRoot.querySelectorAll("*"))];
          const pseudoStyles = [];
          const typographyPseudoProperties = [
            "color",
            "font-family",
            "font-size",
            "font-style",
            "font-weight",
            "letter-spacing",
            "line-height",
            "opacity",
            "text-align",
            "text-transform",
            "-webkit-text-fill-color",
          ];
          const decorativePseudoProperties = [
            "content",
            "display",
            "position",
            "top",
            "right",
            "bottom",
            "left",
            "width",
            "height",
            "margin",
            "padding",
            "color",
            "background",
            "background-color",
            "border",
            "border-radius",
            "box-shadow",
            "font-family",
            "font-size",
            "font-style",
            "font-weight",
            "letter-spacing",
            "line-height",
            "opacity",
            "transform",
            "white-space",
          ];

          const buildPseudoDeclarations = (style, properties, extraCondition = null) => {
            const declarations = {};
            for (const property of properties) {
              let value = style.getPropertyValue(property);
              if (!value) {
                continue;
              }
              if (property === "font-family") {
                value = normalizeStandaloneFontFamily(value);
              }
              declarations[property] = value;
            }

            if (typeof extraCondition === "function" && !extraCondition(declarations)) {
              return null;
            }

            return Object.keys(declarations).length ? declarations : null;
          };

          sourceNodes.forEach((sourceNode, index) => {
            const cloneNode = cloneNodes[index];
            if (!(sourceNode instanceof Element) || !(cloneNode instanceof Element)) {
              return;
            }

            const style = getComputedStyle(sourceNode);
            const declarations = [];
            for (const property of style) {
              if (property.startsWith("--")) {
                continue;
              }
              let value = style.getPropertyValue(property);
              if (!value) {
                continue;
              }
              if (property === "font-family") {
                value = normalizeStandaloneFontFamily(value);
              }
              declarations.push(`${property}: ${value};`);
            }

            cloneNode.setAttribute("style", declarations.join(" "));
            cloneNode.setAttribute("data-web-ui-capture-node", String(index));
            cloneNode.removeAttribute(SELECTED_ATTR);
            cloneNode.removeAttribute(SELECTION_ID_ATTR);

            if (sourceNode instanceof HTMLTextAreaElement && cloneNode instanceof HTMLTextAreaElement) {
              cloneNode.textContent = sourceNode.value;
            }

            if (sourceNode instanceof HTMLInputElement && cloneNode instanceof HTMLInputElement) {
              cloneNode.setAttribute("value", sourceNode.value);
              if (sourceNode.checked) {
                cloneNode.setAttribute("checked", "");
              } else {
                cloneNode.removeAttribute("checked");
              }
            }

            if (
              (sourceNode instanceof HTMLInputElement || sourceNode instanceof HTMLTextAreaElement) &&
              sourceNode.getAttribute("placeholder")
            ) {
              const placeholderStyle = getComputedStyle(sourceNode, "::placeholder");
              const placeholderDeclarations = buildPseudoDeclarations(
                placeholderStyle,
                typographyPseudoProperties,
                (entries) =>
                  Object.entries(entries).some(
                    ([property, value]) =>
                      value &&
                      value !== "normal" &&
                      value !== "none" &&
                      !(property === "opacity" && value === "1"),
                  ),
              );

              if (placeholderDeclarations) {
                pseudoStyles.push({
                  nodeIndex: index,
                  pseudo: "::placeholder",
                  declarations: placeholderDeclarations,
                });
              }
            }

            for (const pseudo of ["::before", "::after"]) {
              const pseudoStyle = getComputedStyle(sourceNode, pseudo);
              const pseudoDeclarations = buildPseudoDeclarations(
                pseudoStyle,
                decorativePseudoProperties,
                (entries) => {
                  const content = String(entries.content || "").trim();
                  return content && content !== "none" && content !== "normal";
                },
              );

              if (pseudoDeclarations) {
                pseudoStyles.push({
                  nodeIndex: index,
                  pseudo,
                  declarations: pseudoDeclarations,
                });
              }
            }
          });

          return {
            cloneRoot,
            pseudoStyles,
          };
        };

        const summarizeInteractionKind = (element) => {
          const tag = element.tagName.toLowerCase();
          const role = (element.getAttribute("role") || "").toLowerCase();
          const type = (element.getAttribute("type") || "").toLowerCase();
          if (
            tag === "textarea" ||
            (tag === "input" && !["checkbox", "radio", "button", "submit"].includes(type))
          ) {
            return "input";
          }
          if (role === "switch" || type === "checkbox" || type === "radio") {
            return "toggle";
          }
          if (role === "tab") {
            return "tab";
          }
          if (element.hasAttribute("aria-haspopup") || element.getAttribute("data-state")) {
            return "expand";
          }
          if (tag === "a") {
            return "navigate";
          }
          return "click";
        };

        const extractFrameworkHandlerHints = (element) => {
          const handlers = new Set();
          try {
            for (const key of Object.getOwnPropertyNames(element)) {
              if (!/^__(reactProps|reactEventHandlers)\$/.test(key)) {
                continue;
              }
              const props = element[key];
              if (!props || typeof props !== "object") {
                continue;
              }
              for (const propName of Object.keys(props)) {
                if (/^on[A-Z]/.test(propName) && typeof props[propName] === "function") {
                  handlers.add(propName);
                }
              }
            }
          } catch {}
          return Array.from(handlers).sort();
        };

        const inferTriggerCandidates = (element, kind, frameworkHandlers) => {
          const triggers = new Set();
          const role = (element.getAttribute("role") || "").toLowerCase();
          const tag = element.tagName.toLowerCase();
          const style = getComputedStyle(element);

          if (kind === "input") {
            triggers.add("focus");
            triggers.add("input");
          }

          if (
            kind === "expand" ||
            kind === "toggle" ||
            kind === "tab" ||
            tag === "button" ||
            tag === "summary" ||
            tag === "a" ||
            role === "button" ||
            role === "tab" ||
            element.hasAttribute("aria-controls") ||
            element.hasAttribute("aria-haspopup") ||
            style.cursor === "pointer"
          ) {
            triggers.add("click");
          }

          if (
            element.hasAttribute("aria-haspopup") ||
            frameworkHandlers.some((name) =>
              /on(MouseEnter|MouseOver|PointerEnter|PointerOver)/.test(name),
            )
          ) {
            triggers.add("hover");
          }

          if (
            frameworkHandlers.some((name) =>
              /on(PointerDown|MouseDown|TouchStart|ContextMenu)/.test(name),
            ) ||
            element.hasAttribute("data-long-press") ||
            element.hasAttribute("data-pressable")
          ) {
            triggers.add("longpress");
          }

          if (!triggers.size) {
            triggers.add(kind === "input" ? "focus" : "click");
          }

          return Array.from(triggers);
        };

        const isVisible = (element) => {
          if (!(element instanceof Element)) {
            return false;
          }
          const style = getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          return (
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            style.opacity !== "0" &&
            rect.width > 4 &&
            rect.height > 4
          );
        };

        const safeTextPattern =
          /(generate|submit|save|delete|remove|create|send|purchase|pay|checkout|download|export|continue|next|login|log in|sign in|logout|sign out|upload|run|start trial)/i;

        const getNodeByIndex = (nodeIndex) => {
          const resolved = targetNodes[Number(nodeIndex)];
          return resolved instanceof Element ? resolved : null;
        };

        const readInteractionState = (element) => {
          const state = {
            ariaExpanded: element.getAttribute("aria-expanded"),
            ariaPressed: element.getAttribute("aria-pressed"),
            ariaSelected: element.getAttribute("aria-selected"),
            dataState: element.getAttribute("data-state"),
            className: element.className || "",
          };

          if (element instanceof HTMLInputElement) {
            state.value = element.value;
            state.checked = element.checked;
            state.inputType = element.type || "";
          } else if (element instanceof HTMLTextAreaElement) {
            state.value = element.value;
          } else if (element instanceof HTMLSelectElement) {
            state.value = element.value;
            state.selectedIndex = element.selectedIndex;
          }

          return state;
        };

        const buildRestoreState = (element) => {
          if (element instanceof HTMLInputElement) {
            return {
              elementKind: "input",
              inputType: element.type || "",
              value: element.value,
              checked: element.checked,
            };
          }

          if (element instanceof HTMLTextAreaElement) {
            return {
              elementKind: "textarea",
              value: element.value,
            };
          }

          if (element instanceof HTMLSelectElement) {
            return {
              elementKind: "select",
              value: element.value,
              selectedIndex: element.selectedIndex,
            };
          }

          return {
            elementKind: "generic",
          };
        };

        const restoreElementState = (element, restoreState) => {
          if (!(element instanceof Element) || !restoreState) {
            return;
          }

          if (element instanceof HTMLInputElement) {
            const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
            if (descriptor?.set) {
              descriptor.set.call(element, restoreState.value || "");
            } else {
              element.value = restoreState.value || "";
            }
            element.checked = Boolean(restoreState.checked);
            element.dispatchEvent(new Event("input", { bubbles: true, cancelable: false }));
            element.dispatchEvent(new Event("change", { bubbles: true, cancelable: false }));
            return;
          }

          if (element instanceof HTMLTextAreaElement) {
            const descriptor = Object.getOwnPropertyDescriptor(
              HTMLTextAreaElement.prototype,
              "value",
            );
            if (descriptor?.set) {
              descriptor.set.call(element, restoreState.value || "");
            } else {
              element.value = restoreState.value || "";
            }
            element.dispatchEvent(new Event("input", { bubbles: true, cancelable: false }));
            element.dispatchEvent(new Event("change", { bubbles: true, cancelable: false }));
            return;
          }

          if (element instanceof HTMLSelectElement) {
            if (Number.isInteger(restoreState.selectedIndex)) {
              element.selectedIndex = restoreState.selectedIndex;
            } else if (typeof restoreState.value === "string") {
              element.value = restoreState.value;
            }
            element.dispatchEvent(new Event("input", { bubbles: true, cancelable: false }));
            element.dispatchEvent(new Event("change", { bubbles: true, cancelable: false }));
          }
        };

        const collectOpenLayers = (triggerElement) => {
          const selectors = [
            "[role='dialog']",
            "[role='menu']",
            "[role='listbox']",
            "[role='tooltip']",
            "[data-state='open']",
            "[data-radix-popper-content-wrapper]",
            "[cmdk-list]",
          ];

          const seen = new Set();
          const elements = [];
          selectors.forEach((selector) => {
            document.querySelectorAll(selector).forEach((node) => {
              if (!(node instanceof Element) || seen.has(node) || !isVisible(node)) {
                return;
              }
              seen.add(node);
              elements.push(node);
            });
          });

          const rootRect = target.getBoundingClientRect();
          const triggerRect =
            triggerElement instanceof Element ? triggerElement.getBoundingClientRect() : null;

          return elements.slice(0, 12).map((element, index) => {
            const rect = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            const { cloneRoot, pseudoStyles } = buildInlineStyledClone(element);
            return {
              index,
              selector: buildSelector(element),
              tagName: element.tagName.toLowerCase(),
              role: element.getAttribute("role") || null,
              textPreview: (element.innerText || element.textContent || "").trim().slice(0, 1200),
              htmlSnippet: element.outerHTML.slice(0, 18000),
              standaloneHtml: cloneRoot.outerHTML,
              pseudoStyles,
              rectViewport: serializeRect(rect),
              relativeToRoot: relativeRectFrom(rect, rootRect),
              offsetFromTrigger: triggerRect ? relativeRectFrom(rect, triggerRect) : null,
              style: {
                backgroundColor: style.backgroundColor,
                border: style.border,
                borderRadius: style.borderRadius,
                boxShadow: style.boxShadow,
                color: style.color,
              },
            };
          });
        };

        if (operationName === "collect") {
          const candidates = [
            ...(target.matches(INTERACTIVE_SELECTOR) ? [target] : []),
            ...Array.from(target.querySelectorAll(INTERACTIVE_SELECTOR)),
          ]
            .filter((element, index, array) => element instanceof Element && array.indexOf(element) === index)
            .filter((element) => isVisible(element))
            .slice(0, 24);

          const probeTargets = candidates
            .map((element, index) => {
              const tagName = element.tagName.toLowerCase();
              const role = (element.getAttribute("role") || "").toLowerCase();
              const type = (element.getAttribute("type") || "").toLowerCase();
              const kind = summarizeInteractionKind(element);
              const text = (element.innerText || element.textContent || "").trim().slice(0, 300);
              const ariaLabel = element.getAttribute("aria-label") || "";
              const href = element.getAttribute("href") || "";
              const dangerText = [text, ariaLabel, href].filter(Boolean).join(" ");
              const disabled =
                element.hasAttribute("disabled") ||
                element.getAttribute("aria-disabled") === "true";
              const frameworkHandlers = extractFrameworkHandlerHints(element);

              const safeToProbe =
                !disabled &&
                !safeTextPattern.test(dangerText) &&
                type !== "submit" &&
                type !== "reset" &&
                (kind === "expand" ||
                  kind === "toggle" ||
                  kind === "tab" ||
                  kind === "input" ||
                  role === "button" ||
                  (tagName === "button" && type !== "submit") ||
                  element.hasAttribute("aria-controls") ||
                  element.hasAttribute("aria-haspopup"));

              return {
                element,
                index,
                nodeIndex: nodeIndexMap.get(element) ?? null,
                kind,
                tagName,
                role,
                type,
                text,
                ariaLabel,
                href,
                selector: buildSelector(element),
                frameworkHandlers,
                safeToProbe,
              };
            })
            .filter((item) => item.safeToProbe && Number.isInteger(item.nodeIndex))
            .map((item) => ({
              index: item.index,
              nodeIndex: item.nodeIndex,
              kind: item.kind,
              tagName: item.tagName,
              role: item.role || null,
              type: item.type || null,
              text: item.text,
              ariaLabel: item.ariaLabel || null,
              href: item.href || null,
              selector: item.selector,
              hintedTriggers: inferTriggerCandidates(item.element, item.kind, item.frameworkHandlers),
            }))
            .slice(0, 12);

          return {
            currentUrl: location.href,
            targetInfo: {
              selector: buildSelector(target),
              tagName: target.tagName.toLowerCase(),
              rectViewport: serializeRect(target.getBoundingClientRect()),
            },
            probeTargets,
            diagnostics: {
              resolvedTarget: {
                selector: buildSelector(target),
                tagName: target.tagName.toLowerCase(),
                rectViewport: serializeRect(target.getBoundingClientRect()),
              },
              candidateCount: candidates.length,
              probeTargetCount: probeTargets.length,
              probeTargets: probeTargets.map((item) => ({
                nodeIndex: item.nodeIndex,
                kind: item.kind,
                selector: item.selector,
                text: item.text,
                hintedTriggers: item.hintedTriggers || [],
              })),
              skippedTargets: candidates
                .filter((element) => !probeTargets.some((item) => item.nodeIndex === nodeIndexMap.get(element)))
                .map((element) => {
                  const tagName = element.tagName.toLowerCase();
                  const role = (element.getAttribute("role") || "").toLowerCase();
                  const type = (element.getAttribute("type") || "").toLowerCase();
                  const kind = summarizeInteractionKind(element);
                  const text = (element.innerText || element.textContent || "").trim().slice(0, 300);
                  const ariaLabel = element.getAttribute("aria-label") || "";
                  const href = element.getAttribute("href") || "";
                  const dangerText = [text, ariaLabel, href].filter(Boolean).join(" ");
                  const disabled =
                    element.hasAttribute("disabled") ||
                    element.getAttribute("aria-disabled") === "true";

                  let skipReason = "filtered";
                  if (disabled) {
                    skipReason = "disabled";
                  } else if (safeTextPattern.test(dangerText)) {
                    skipReason = "danger-text";
                  } else if (type === "submit" || type === "reset") {
                    skipReason = "form-action";
                  }

                  return {
                    kind,
                    selector: buildSelector(element),
                    text,
                    ariaLabel: ariaLabel || null,
                    skipReason,
                    role: role || null,
                    tagName,
                  };
                }),
            },
          };
        }

        if (operationName === "snapshot") {
          const element = getNodeByIndex(options.nodeIndex);
          if (!(element instanceof Element)) {
            return {
              currentUrl: location.href,
              missingTarget: true,
            };
          }

          if (options.scrollIntoView) {
            try {
              element.scrollIntoView({
                block: "center",
                inline: "center",
              });
            } catch {
              element.scrollIntoView();
            }
          }

          const triggerRect = element.getBoundingClientRect();
          const rootRect = target.getBoundingClientRect();
          const { cloneRoot: triggerCloneRoot, pseudoStyles: triggerPseudoStyles } =
            buildInlineStyledClone(element);

          return {
            currentUrl: location.href,
            rootRectViewport: serializeRect(rootRect),
            triggerRectViewport: serializeRect(triggerRect),
            triggerRectRelativeToRoot: relativeRectFrom(triggerRect, rootRect),
            state: readInteractionState(element),
            restoreState: buildRestoreState(element),
            triggerPresentation: {
              standaloneHtml: triggerCloneRoot.outerHTML,
              pseudoStyles: triggerPseudoStyles,
            },
            layers: options.includeLayers ? collectOpenLayers(element) : [],
          };
        }

        if (operationName === "restore") {
          const element = getNodeByIndex(options.nodeIndex);
          if (!(element instanceof Element)) {
            return {
              currentUrl: location.href,
              restored: false,
              missingTarget: true,
            };
          }

          restoreElementState(element, options.restoreState || null);
          if (document.activeElement instanceof HTMLElement) {
            try {
              document.activeElement.blur();
            } catch {}
          }

          return {
            currentUrl: location.href,
            restored: true,
          };
        }

        return {
          error: `Unknown probe operation: ${String(operationName || "")}`,
          phase: operationName,
        };
      } catch (error) {
        return {
          error: error instanceof Error ? error.message : String(error),
          phase: operationName,
        };
      }
    },
  });

  return results?.[0]?.result || null;
}

async function cleanupProbeAttempt(tabId, selectionContext, probeTarget, restoreState) {
  try {
    await callPageProbeRuntime(tabId, "restore", selectionContext, {
      nodeIndex: probeTarget.nodeIndex,
      restoreState,
    });
  } catch {}

  await resetDebuggerSurface(tabId);
}

async function performProbeAction(tabId, triggerEvent, rect, restoreState) {
  if (triggerEvent === "hover") {
    await performTrustedHover(tabId, rect);
    return;
  }

  if (triggerEvent === "longpress") {
    await beginTrustedLongPress(tabId, rect);
    return;
  }

  if (triggerEvent === "focus") {
    await performTrustedFocus(tabId, rect);
    return;
  }

  if (triggerEvent === "input") {
    await performTrustedFocus(tabId, rect);
    await waitForDelay(60);
    const sampleText = buildProbeSampleValue(restoreState);
    if (sampleText) {
      await insertTrustedText(tabId, sampleText);
    }
    return;
  }

  await performTrustedClick(tabId, rect);
}

function getProbeAttemptDelay(triggerEvent) {
  if (triggerEvent === "hover") {
    return 320;
  }
  if (triggerEvent === "longpress") {
    return 220;
  }
  if (triggerEvent === "input") {
    return 180;
  }
  if (triggerEvent === "focus") {
    return 140;
  }
  return 240;
}

async function probeSelectionInteractionsInTab(tabId, selectionContext) {
  const collectResult = await callPageProbeRuntime(tabId, "collect", selectionContext, {});
  if (!collectResult || collectResult.error) {
    return {
      probeCount: 0,
      probes: [],
      error:
        collectResult?.error || "Failed to resolve interactive elements for live probing.",
      diagnostics: collectResult?.diagnostics || null,
    };
  }

  const probes = [];
  let sessionInfo = null;

  try {
    sessionInfo = await ensureDebuggerSessionForTab(tabId);
    await resetDebuggerSurface(tabId);

    for (const probeTarget of collectResult.probeTargets || []) {
      const beforeSnapshot = await callPageProbeRuntime(tabId, "snapshot", selectionContext, {
        nodeIndex: probeTarget.nodeIndex,
        includeLayers: false,
        scrollIntoView: true,
      });

      if (!beforeSnapshot || beforeSnapshot.error || beforeSnapshot.missingTarget) {
        probes.push({
          index: probeTarget.index,
          nodeIndex: probeTarget.nodeIndex,
          kind: probeTarget.kind,
          selector: probeTarget.selector,
          tagName: probeTarget.tagName,
          role: probeTarget.role || null,
          text: probeTarget.text,
          ariaLabel: probeTarget.ariaLabel || null,
          action: probeTarget.hintedTriggers?.[0] || (probeTarget.kind === "input" ? "focus" : "click"),
          triggerEvent:
            probeTarget.hintedTriggers?.[0] || (probeTarget.kind === "input" ? "focus" : "click"),
          error:
            beforeSnapshot?.error ||
            "Probe target is no longer available in the live page.",
          layers: [],
        });
        continue;
      }

      const beforeState = beforeSnapshot.state || null;
      const restoreState = beforeSnapshot.restoreState || null;
      const attempts = [];
      const variants = [];
      let finalAttempt = null;

      try {
        const triggerCandidates =
          probeTarget.hintedTriggers || [probeTarget.kind === "input" ? "focus" : "click"];

        for (const triggerEvent of triggerCandidates) {
          const beforeTabState = await chrome.tabs.get(tabId);
          const beforeUrl =
            beforeSnapshot.currentUrl || beforeTabState.pendingUrl || beforeTabState.url || "";
          let actionError = null;

          try {
            await performProbeAction(
              tabId,
              triggerEvent,
              beforeSnapshot.triggerRectViewport,
              restoreState,
            );
          } catch (error) {
            actionError = error instanceof Error ? error.message : String(error);
          }

          await waitForDelay(getProbeAttemptDelay(triggerEvent));

          const afterTabState = await chrome.tabs.get(tabId);
          const afterUrl = afterTabState.pendingUrl || afterTabState.url || beforeUrl;
          const fullNavigation = hasFullNavigation(beforeUrl, afterUrl);

          let afterSnapshot = null;
          if (!fullNavigation) {
            afterSnapshot = await callPageProbeRuntime(tabId, "snapshot", selectionContext, {
              nodeIndex: probeTarget.nodeIndex,
              includeLayers: true,
              scrollIntoView: false,
            });
          }

          const afterState = afterSnapshot?.state || null;
          const stateChanged =
            JSON.stringify(beforeState) !== JSON.stringify(afterState);
          const layerCount = afterSnapshot?.layers?.length || 0;

          attempts.push({
            triggerEvent,
            layerCount,
            fullNavigation,
            stateChanged,
            afterState,
            error: actionError,
          });

          finalAttempt = {
            triggerEvent,
            fullNavigation,
            sameDocument: !fullNavigation,
            stateChanged,
            afterState,
            rootRectViewport:
              afterSnapshot?.rootRectViewport || beforeSnapshot.rootRectViewport || null,
            triggerRectViewport:
              afterSnapshot?.triggerRectViewport || beforeSnapshot.triggerRectViewport || null,
            triggerRectRelativeToRoot:
              afterSnapshot?.triggerRectRelativeToRoot ||
              beforeSnapshot.triggerRectRelativeToRoot ||
              null,
            triggerPresentation: afterSnapshot?.triggerPresentation || null,
            layers: afterSnapshot?.layers || [],
          };

          if (fullNavigation || layerCount || stateChanged) {
            variants.push({
              triggerEvent,
              fullNavigation,
              sameDocument: !fullNavigation,
              stateChanged,
              afterState,
              rootRectViewport: finalAttempt.rootRectViewport,
              triggerRectViewport: finalAttempt.triggerRectViewport,
              triggerRectRelativeToRoot: finalAttempt.triggerRectRelativeToRoot,
              triggerPresentation: finalAttempt.triggerPresentation,
              layers: finalAttempt.layers,
            });
          }

          await cleanupProbeAttempt(tabId, selectionContext, probeTarget, restoreState);

          if (fullNavigation) {
            break;
          }
        }

        const primaryVariant =
          variants.find((variant) => (variant.layers || []).length) ||
          variants.find((variant) => variant.stateChanged) ||
          finalAttempt;

        probes.push({
          index: probeTarget.index,
          nodeIndex: probeTarget.nodeIndex,
          kind: probeTarget.kind,
          selector: probeTarget.selector,
          tagName: probeTarget.tagName,
          role: probeTarget.role || null,
          text: probeTarget.text,
          ariaLabel: probeTarget.ariaLabel || null,
          action:
            primaryVariant?.triggerEvent ||
            (probeTarget.kind === "input" ? "focus" : "click"),
          triggerEvent:
            primaryVariant?.triggerEvent ||
            (probeTarget.kind === "input" ? "focus" : "click"),
          attempts,
          variants,
          fullNavigation: Boolean(primaryVariant?.fullNavigation),
          sameDocument: primaryVariant ? Boolean(primaryVariant.sameDocument) : true,
          beforeState,
          afterState: primaryVariant?.afterState || beforeState,
          rootRectViewport:
            primaryVariant?.rootRectViewport || beforeSnapshot.rootRectViewport || null,
          triggerRectViewport:
            primaryVariant?.triggerRectViewport || beforeSnapshot.triggerRectViewport || null,
          triggerRectRelativeToRoot:
            primaryVariant?.triggerRectRelativeToRoot ||
            beforeSnapshot.triggerRectRelativeToRoot ||
            null,
          triggerPresentation: primaryVariant?.triggerPresentation || null,
          layers: primaryVariant?.layers || [],
        });

        if (primaryVariant?.fullNavigation) {
          break;
        }
      } catch (error) {
        await cleanupProbeAttempt(tabId, selectionContext, probeTarget, restoreState);
        probes.push({
          index: probeTarget.index,
          nodeIndex: probeTarget.nodeIndex,
          kind: probeTarget.kind,
          selector: probeTarget.selector,
          tagName: probeTarget.tagName,
          role: probeTarget.role || null,
          text: probeTarget.text,
          ariaLabel: probeTarget.ariaLabel || null,
          action: probeTarget.hintedTriggers?.[0] || (probeTarget.kind === "input" ? "focus" : "click"),
          triggerEvent:
            probeTarget.hintedTriggers?.[0] || (probeTarget.kind === "input" ? "focus" : "click"),
          attempts,
          error: error instanceof Error ? error.message : String(error),
          layers: [],
        });
      }
    }

    return {
      probeCount: probes.length,
      probes,
      diagnostics: {
        ...(collectResult.diagnostics || {}),
        transport: "chrome.debugger",
        persistentSession: true,
        debuggerSessionReused: Boolean(sessionInfo?.reused),
      },
    };
  } catch (error) {
    return {
      probeCount: probes.length,
      probes,
      error: error instanceof Error ? error.message : String(error),
      diagnostics: {
        ...(collectResult.diagnostics || {}),
        transport: "chrome.debugger",
        persistentSession: true,
        debuggerSessionReused: Boolean(sessionInfo?.reused),
      },
    };
  } finally {
    try {
      await resetDebuggerSurface(tabId);
    } catch {}
  }
}

function sanitizeFileSegment(value, fallback = "asset") {
  const normalized = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || fallback;
}

function extensionFromMimeType(mimeType) {
  const normalized = String(mimeType || "").toLowerCase();
  if (normalized.includes("svg")) return "svg";
  if (normalized.includes("png")) return "png";
  if (normalized.includes("jpeg")) return "jpg";
  if (normalized.includes("webp")) return "webp";
  if (normalized.includes("gif")) return "gif";
  if (normalized.includes("avif")) return "avif";
  if (normalized.includes("bmp")) return "bmp";
  if (normalized.includes("icon")) return "ico";
  return null;
}

function extensionFromUrl(url) {
  try {
    const pathname = new URL(url).pathname;
    const match = pathname.match(/\.([a-z0-9]{2,5})$/i);
    return match ? match[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.subarray(index, index + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

async function fetchResourceAsData(resource, index) {
  if (!resource?.url) {
    return {
      ...resource,
      skipped: true,
      reason: "missing-url",
    };
  }

  try {
    const response = await fetch(resource.url, {
      credentials: "include",
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const blob = await response.blob();
    if (blob.size > 5 * 1024 * 1024) {
      return {
        ...resource,
        skipped: true,
        reason: "too-large",
        size: blob.size,
      };
    }

    const mimeType = blob.type || response.headers.get("content-type") || "application/octet-stream";
    const extension =
      extensionFromMimeType(mimeType) ||
      extensionFromUrl(resource.url) ||
      (resource.kind === "favicon" ? "ico" : "bin");
    const fileBase = sanitizeFileSegment(resource.fileHint, `${resource.kind || "asset"}-${index + 1}`);
    const fileName = `${fileBase}.${extension}`;

    return {
      ...resource,
      ok: true,
      mimeType,
      size: blob.size,
      fileName,
      dataBase64: arrayBufferToBase64(await blob.arrayBuffer()),
    };
  } catch (error) {
    return {
      ...resource,
      skipped: true,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

async function collectDownloadedResources(resourceManifest) {
  const externalResources = resourceManifest?.external || [];
  const inlineSvgs = resourceManifest?.inlineSvgs || [];

  const downloadedExternal = [];
  for (const [index, resource] of externalResources.entries()) {
    downloadedExternal.push(await fetchResourceAsData(resource, index));
  }

  const inlineSvgFiles = inlineSvgs.map((resource, index) => ({
    ...resource,
    ok: true,
    fileName: `${sanitizeFileSegment(resource.fileHint, `inline-svg-${index + 1}`)}.svg`,
  }));

  return {
    external: downloadedExternal,
    inlineSvgs: inlineSvgFiles,
  };
}

function stripCaptureAttributes(html) {
  return String(html || "")
    .replace(/\sdata-web-ui-extension-selected="1"/g, "")
    .replace(/\sdata-web-ui-selection-id="[^"]*"/g, "");
}

function buildFallbackInspectedSelection(selection, pageTheme, warning) {
  const theme = selection?.pageTheme || pageTheme || {};
  const colors = theme.colors || {};
  const surface = theme.surface || {};
  const outerHTML = stripCaptureAttributes(selection?.htmlSnippet || "");
  const fontFamily = theme.fontFamily || "sans-serif";
  const backgroundColor = colors.panelBackground || "#ffffff";
  const pageBackground = colors.pageBackground || colors.canvasGray || "#f3f4f6";
  const ink = colors.ink || "rgb(15, 15, 16)";
  const stroke = colors.stroke || "rgba(15, 15, 16, 0.08)";
  const borderRadius = surface.borderRadius || "20px";
  const boxShadow = surface.shadow || "none";
  const rect = selection?.rect || null;
  const standaloneDocument = [
    "<!doctype html>",
    "<html>",
    "<head>",
    '<meta charset="UTF-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `<title>${selection?.title || theme.title || "Captured Component"}</title>`,
    "<style>",
    `html, body { margin: 0; padding: 0; background: ${pageBackground}; font-family: ${fontFamily}; color: ${ink}; }`,
    "body { padding: 24px; }",
    ".capture-root { display: inline-block; }",
    "</style>",
    "</head>",
    "<body>",
    `<div class="capture-root">${outerHTML}</div>`,
    "</body>",
    "</html>",
  ].join("");

  return {
    tagName: selection?.tagName || "div",
    className: "",
    classes: [],
    attributes: {},
    stateAttributes: {},
    eventAttributes: {},
    outerHTML,
    standaloneHTML: outerHTML,
    standaloneDocument,
    innerText: selection?.textPreview || "",
    childElementCount: null,
    devicePixelRatio: 1,
    rectViewport: null,
    rectPage: rect,
    styleSummary: {
      layout: {},
      sizing: {
        width: rect?.width ? `${rect.width}px` : "",
        height: rect?.height ? `${rect.height}px` : "",
      },
      spacing: {},
      typography: {
        "font-family": fontFamily,
        color: ink,
      },
      appearance: {
        "background-color": backgroundColor,
        border: `1px solid ${stroke}`,
        "border-radius": borderRadius,
        "box-shadow": boxShadow,
      },
    },
    interactionSummary: {
      rootCursor: "",
      interactiveDescendantCount: 0,
      interactionKinds: [],
      hasInlineHandlers: false,
    },
    interactiveElements: [],
    resources: {
      external: [],
      inlineSvgs: [],
    },
    computedStyles: {
      "font-family": fontFamily,
      color: ink,
      "background-color": backgroundColor,
      border: `1px solid ${stroke}`,
      "border-radius": borderRadius,
      "box-shadow": boxShadow,
    },
    partial: true,
    captureWarning:
      warning ||
      "Live element re-inspection failed. Exported a cached selection snapshot instead.",
  };
}

async function buildSelectionExportPayload() {
  const state = await getStoredState();
  if (!state.latestSelection) {
    throw new Error("No UI selection available to export.");
  }

  const tab = await getActiveInspectableTab();
  if (state.latestSelection.tabId && tab.id !== state.latestSelection.tabId) {
    throw new Error("Open the same tab where you selected the component before exporting.");
  }

  let inspectedSelection = null;
  let captureWarning = null;

  try {
    inspectedSelection = await inspectSelectionInTab(tab.id, state.latestSelection);
  } catch (error) {
    captureWarning = error instanceof Error ? error.message : String(error);
  }

  if (!inspectedSelection || inspectedSelection.error) {
    captureWarning =
      inspectedSelection?.error ||
      captureWarning ||
      "Failed to inspect the selected element in the live page.";
    inspectedSelection = buildFallbackInspectedSelection(
      state.latestSelection,
      state.latestSelection?.pageTheme || state.pageTheme || null,
      captureWarning,
    );
  }

  let screenshotDataUrl = null;
  try {
    screenshotDataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
      format: "png",
    });
  } catch {}

  let interactionProbes = {
    enabled: Boolean(state.fullBrowserController),
    probeCount: 0,
    probes: [],
    diagnostics: null,
  };
  if (state.fullBrowserController) {
    try {
      const probeResult = await probeSelectionInteractionsInTab(tab.id, state.latestSelection);
      if (probeResult && !probeResult.error) {
        interactionProbes = {
          enabled: true,
          probeCount: probeResult.probeCount || 0,
          probes: probeResult.probes || [],
          diagnostics: probeResult.diagnostics || null,
        };
      } else if (probeResult?.error) {
        interactionProbes = {
          enabled: true,
          probeCount: 0,
          probes: [],
          error: probeResult.error,
          diagnostics: probeResult.diagnostics || null,
        };
      }
    } catch (error) {
      interactionProbes = {
        enabled: true,
        probeCount: 0,
        probes: [],
        error: error instanceof Error ? error.message : String(error),
        diagnostics: null,
      };
    }
  }

  const downloadedResources = await collectDownloadedResources(inspectedSelection.resources);

  return {
    exportedAt: new Date().toISOString(),
    page: {
      url: tab.url,
      title: tab.title,
      windowId: tab.windowId,
    },
    permissions: {
      captureCurrentPageOnly: Boolean(state.captureCurrentPageOnly),
      fullBrowserController: Boolean(state.fullBrowserController),
    },
    pageTheme: state.latestSelection?.pageTheme || state.pageTheme || null,
    latestSelection: state.latestSelection,
    inspectedSelection,
    interactionProbes,
    resources: downloadedResources,
    screenshotDataUrl,
    captureWarning,
  };
}

async function probeActivePageTheme() {
  const tab = await getActiveInspectableTab();

  const results = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => {
      const isReadableColor = (value) => {
        if (!value) return false;
        const normalized = String(value).trim().toLowerCase();
        return (
          normalized !== "transparent" &&
          normalized !== "rgba(0, 0, 0, 0)" &&
          normalized !== "inherit" &&
          normalized !== "initial"
        );
      };

      const pickFirstReadableValue = (values, fallback = null) => {
        for (const value of values) {
          if (isReadableColor(value)) {
            return value;
          }
        }
        return fallback;
      };

      const pickFirstDefinedValue = (values, fallback = null) => {
        for (const value of values) {
          if (value && String(value).trim()) {
            return value;
          }
        }
        return fallback;
      };

      const parseColor = (value) => {
        if (!value) return null;
        const normalized = String(value).trim().toLowerCase();
        if (
          normalized === "transparent" ||
          normalized === "inherit" ||
          normalized === "initial" ||
          normalized === "unset"
        ) {
          return null;
        }

        const rgbMatch = normalized.match(
          /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:[\s,/]+([0-9.]+))?\s*\)$/,
        );
        if (!rgbMatch) {
          return null;
        }

        return {
          r: Number(rgbMatch[1]),
          g: Number(rgbMatch[2]),
          b: Number(rgbMatch[3]),
          a: rgbMatch[4] === undefined ? 1 : Number(rgbMatch[4]),
        };
      };

      const toRgb = (color) => {
        if (!color) return null;
        return `rgb(${Math.round(color.r)}, ${Math.round(color.g)}, ${Math.round(color.b)})`;
      };

      const toRgba = (color, alpha) => {
        if (!color) return null;
        return `rgba(${Math.round(color.r)}, ${Math.round(color.g)}, ${Math.round(color.b)}, ${alpha})`;
      };

      const findCanvasGray = () => {
        const viewportArea = Math.max(window.innerWidth * window.innerHeight, 1);
        const seen = new Set();
        const candidates = [
          document.body,
          document.querySelector("main"),
          ...Array.from(document.querySelectorAll("section, article, aside, div")),
        ];

        let best = null;

        for (const candidate of candidates.slice(0, 260)) {
          if (!(candidate instanceof Element) || seen.has(candidate)) {
            continue;
          }
          seen.add(candidate);

          const rect = candidate.getBoundingClientRect();
          const area = rect.width * rect.height;
          if (area < viewportArea * 0.04) {
            continue;
          }

          const color = parseColor(getComputedStyle(candidate).backgroundColor);
          if (!color || color.a < 0.72) {
            continue;
          }

          const average = (color.r + color.g + color.b) / 3;
          const spread = Math.max(color.r, color.g, color.b) - Math.min(color.r, color.g, color.b);
          if (average > 251 || average < 214 || spread > 14) {
            continue;
          }

          const score = area - Math.abs(average - 242) * 600;
          if (!best || score > best.score) {
            best = {
              score,
              color,
            };
          }
        }

        return best ? toRgb(best.color) : "rgb(243, 244, 246)";
      };

      const softenColor = (value, alpha, fallback) => {
        const parsed = parseColor(value);
        if (!parsed) {
          return fallback;
        }
        return toRgba(parsed, alpha);
      };

      const rootStyle = getComputedStyle(document.documentElement);
      const bodyStyle = getComputedStyle(document.body || document.documentElement);

      const findSurfaceNode = () => {
        const seeds = [];
        if (document.activeElement instanceof Element) {
          let current = document.activeElement;
          for (let index = 0; index < 5 && current; index += 1) {
            seeds.push(current);
            current = current.parentElement;
          }
        }

        const queried = Array.from(
          document.querySelectorAll(
            "[data-web-ui-extension-selected='1'], [role='dialog'], textarea, input, button, form, main, section, article, div",
          ),
        ).slice(0, 160);

        const candidates = [...seeds, ...queried];

        for (const candidate of candidates) {
          if (!(candidate instanceof Element)) continue;
          const rect = candidate.getBoundingClientRect();
          if (rect.width < 120 || rect.height < 40) continue;
          const style = getComputedStyle(candidate);
          const radius = style.borderRadius;
          const hasRadius = radius && radius !== "0px";
          const hasShadow = style.boxShadow && style.boxShadow !== "none";
          const hasSurface = isReadableColor(style.backgroundColor);
          if (hasRadius || hasShadow || hasSurface) {
            return candidate;
          }
        }

        return document.body || document.documentElement;
      };

      const mainTarget = findSurfaceNode();
      const targetStyle = getComputedStyle(mainTarget);

      const accentCandidate =
        mainTarget.querySelector?.("button, [role='button'], a[href], input, textarea") ||
        document.querySelector("button, [role='button'], a[href], input, textarea");
      const accentStyle = accentCandidate ? getComputedStyle(accentCandidate) : null;
      const faviconNode = document.querySelector("link[rel*='icon']");

      return {
        host: location.host,
        origin: location.origin,
        title: document.title,
        faviconUrl: faviconNode?.href || null,
        fontFamily: pickFirstDefinedValue(
          [targetStyle.fontFamily, bodyStyle.fontFamily, rootStyle.fontFamily],
          '"Avenir Next", "Segoe UI", sans-serif',
        ),
        colors: {
          canvasGray: findCanvasGray(),
          pageBackground: pickFirstReadableValue(
            [bodyStyle.backgroundColor, rootStyle.backgroundColor],
            "#ffffff",
          ),
          panelBackground: pickFirstReadableValue(
            [targetStyle.backgroundColor, bodyStyle.backgroundColor, "#ffffff"],
            "#ffffff",
          ),
          panelSoft: pickFirstReadableValue(
            [bodyStyle.backgroundColor, rootStyle.backgroundColor, "#f8fafc"],
            "#f8fafc",
          ),
          ink: pickFirstReadableValue([targetStyle.color, bodyStyle.color, rootStyle.color], "#18181b"),
          muted: softenColor(
            pickFirstReadableValue([targetStyle.color, bodyStyle.color, rootStyle.color], "rgb(15, 15, 16)"),
            0.62,
            "rgba(15, 15, 16, 0.62)",
          ),
          accent: pickFirstReadableValue(
            [
              accentStyle?.backgroundColor,
              accentStyle?.color,
              accentStyle?.borderColor,
              targetStyle.borderColor,
              targetStyle.color,
            ],
            "rgb(15, 15, 16)",
          ),
          accentStrong: pickFirstReadableValue(
            [
              accentStyle?.backgroundColor,
              accentStyle?.color,
              targetStyle.color,
              bodyStyle.color,
            ],
            "rgb(15, 15, 16)",
          ),
          stroke: softenColor(
            pickFirstReadableValue(
              [targetStyle.borderColor, bodyStyle.borderColor, targetStyle.color, "rgb(15, 15, 16)"],
              "rgb(15, 15, 16)",
            ),
            0.08,
            "rgba(15, 15, 16, 0.08)",
          ),
        },
        surface: {
          borderRadius: targetStyle.borderRadius || "22px",
          shadow: targetStyle.boxShadow || "0 6px 20px rgba(15,15,16,0.06)",
        },
      };
    },
  });

  return results?.[0]?.result || null;
}

async function getStateForPopup() {
  const state = await getStoredState();

  if (!state.pickerActive) {
    try {
      const tab = await getActiveInspectableTab();
      await cleanupPickerInTab(tab.id);
    } catch {}
  }

  try {
    const pageTheme = await probeActivePageTheme();
    if (pageTheme) {
      return patchStoredState({
        pageTheme,
        lastError: null,
      });
    }
  } catch {}

  return state;
}

async function startPicker() {
  const state = await getStoredState();
  if (!state.captureCurrentPageOnly && !state.fullBrowserController) {
    throw new Error("Enable a permission mode before starting UI selection.");
  }

  if (state.pickerActive) {
    await stopPickerIfActive();
  }

  const tab = await getActiveInspectableTab();

  try {
    await chrome.tabs.sendMessage(tab.id, {
      type: "float-picker:suspend",
    });
  } catch {}

  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ["content-script.js"],
  });

  const response = await chrome.tabs.sendMessage(tab.id, {
    type: "picker:start",
    mode: state.fullBrowserController ? "full-browser-controller" : "current-page-only",
  });

  if (!response?.ok) {
    throw new Error(response?.error || "Failed to start UI selection.");
  }

  return patchStoredState({
    pickerActive: true,
    pickerTabId: tab.id,
    pickerStartedAt: new Date().toISOString(),
    lastError: null,
  });
}

chrome.runtime.onInstalled.addListener(() => {
  void initializeDefaults();
});

chrome.runtime.onStartup.addListener(() => {
  void initializeDefaults();
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void releaseDebuggerSessionForTab(tabId);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case "state:get": {
        sendResponse({
          ok: true,
          state: await getStateForPopup(),
        });
        return;
      }

      case "state:set-capture-current-page-only": {
        sendResponse({
          ok: true,
          state: await setCaptureCurrentPageOnly(Boolean(message.enabled)),
        });
        return;
      }

      case "state:set-full-browser-controller": {
        sendResponse({
          ok: true,
          state: await setFullBrowserController(Boolean(message.enabled)),
        });
        return;
      }

      case "state:clear-selection": {
        const previousState = await getStoredState();
        await stopPickerIfActive();
        try {
          const tab = await getActiveInspectableTab();
          await cleanupPickerInTab(tab.id);
        } catch {}
        if (previousState.latestSelection?.tabId) {
          try {
            await chrome.tabs.sendMessage(previousState.latestSelection.tabId, {
              type: "float-picker:clear",
            });
          } catch {}
        }
        sendResponse({
          ok: true,
          state: await patchStoredState({
            latestSelection: null,
            lastError: null,
          }),
        });
        return;
      }

      case "picker:start": {
        sendResponse({
          ok: true,
          state: await startPicker(),
        });
        return;
      }

      case "picker:stop": {
        await stopPickerIfActive();
        sendResponse({
          ok: true,
          state: await getStoredState(),
        });
        return;
      }

      case "picker:selected": {
        await cleanupPickerInTab(sender.tab?.id || null);
        const nextState = await patchStoredState({
          latestSelection: {
            ...message.selection,
            tabId: sender.tab?.id || null,
            capturedAt: new Date().toISOString(),
          },
          pageTheme: message.selection?.pageTheme || null,
          pickerActive: false,
          pickerTabId: null,
          pickerStartedAt: null,
          lastError: null,
        });

        if (nextState.fullBrowserController && sender.tab?.id) {
          try {
            await ensureDebuggerSessionForTab(sender.tab.id);
          } catch (error) {
            await patchStoredState({
              lastError: error instanceof Error ? error.message : String(error),
            });
          }
        }

        sendResponse({
          ok: true,
          state: await getStoredState(),
        });
        return;
      }

      case "float-picker:selected": {
        sendResponse({
          ok: true,
          state: await patchStoredState({
            latestSelection: {
              ...message.selection,
              source: "floating-inspector",
              tabId: sender.tab?.id || null,
              capturedAt: new Date().toISOString(),
            },
            pageTheme: message.selection?.pageTheme || null,
            lastError: null,
          }),
        });
        return;
      }

      case "float-picker:cleared": {
        sendResponse({
          ok: true,
          state: await patchStoredState({
            latestSelection: null,
            pageTheme: message.pageTheme || (await getStoredState()).pageTheme || null,
            lastError: null,
          }),
        });
        return;
      }

      case "picker:cancelled": {
        await cleanupPickerInTab(sender.tab?.id || null);
        sendResponse({
          ok: true,
          state: await patchStoredState({
            pickerActive: false,
            pickerTabId: null,
            pickerStartedAt: null,
            lastError: "UI selection was cancelled.",
          }),
        });
        return;
      }

      case "picker:stopped": {
        await cleanupPickerInTab(sender.tab?.id || null);
        sendResponse({
          ok: true,
          state: await patchStoredState({
            pickerActive: false,
            pickerTabId: null,
            pickerStartedAt: null,
            lastError: null,
          }),
        });
        return;
      }

      case "picker:timed-out": {
        await cleanupPickerInTab(sender.tab?.id || null);
        sendResponse({
          ok: true,
          state: await patchStoredState({
            pickerActive: false,
            pickerTabId: null,
            pickerStartedAt: null,
            lastError: "UI selection timed out. Start it again when you need it.",
          }),
        });
        return;
      }

      case "selection:build-export": {
        sendResponse({
          ok: true,
          payload: await buildSelectionExportPayload(),
        });
        return;
      }

      default:
        sendResponse({
          ok: false,
          error: "Unsupported message.",
        });
    }
  })().catch(async (error) => {
    const messageText = error instanceof Error ? error.message : String(error);
    const state = await patchStoredState({
      lastError: messageText,
    });
    sendResponse({
      ok: false,
      error: messageText,
      state,
    });
  });

  return true;
});
