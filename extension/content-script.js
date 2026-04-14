(function bootstrapPicker() {
  const SELECTED_ATTR = "data-web-ui-extension-selected";
  const SELECTION_ID_ATTR = "data-web-ui-selection-id";
  const OVERLAY_ATTR = "data-web-ui-extension-overlay";
  const HINT_ATTR = "data-web-ui-extension-hint";
  const CONTROLLER_KEY = "__webUiExtensionPickerController";
  const BOOTSTRAP_KEY = "__webUiExtensionPickerBootstrapped";
  const MESSAGE_LISTENER_KEY = "__webUiExtensionPickerMessageListener";
  const STOP_EVENT = "web-ui-extension:force-stop-picker";
  const STOP_EVENT_HANDLER_KEY = "__webUiExtensionPickerStopEventHandler";
  const FLOATING_HOST_ATTR = "data-webui-float-host";
  const FLOATING_OVERLAY_ATTR = "data-webui-float-overlay";
  const FLOATING_LABEL_ATTR = "data-webui-float-label";
  const SUPPORTS_DISPLAY_P3 =
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports("color", "color(display-p3 0.11 0.49 0.45 / 0.9)");
  const SUPPORTS_SMOOTH_CORNER =
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports("corner-shape", "superellipse(0.6)");

  function removePickerArtifacts() {
    document.querySelectorAll(`[${OVERLAY_ATTR}="1"], [${HINT_ATTR}="1"]`).forEach((node) => {
      node.remove();
    });
  }

  function teardownExistingPicker() {
    const controller = window[CONTROLLER_KEY];
    if (!controller) {
      removePickerArtifacts();
      return;
    }

    document.removeEventListener("mousemove", controller.onMove, true);
    document.removeEventListener("click", controller.onClick, true);
    document.removeEventListener("keydown", controller.onKeyDown, true);
    window.clearTimeout(controller.timeoutId);

    if (controller.overlay?.isConnected) {
      controller.overlay.remove();
    }

    if (controller.hint?.isConnected) {
      controller.hint.remove();
    }

    delete window[CONTROLLER_KEY];
    removePickerArtifacts();
  }

  if (window[MESSAGE_LISTENER_KEY]) {
    chrome.runtime.onMessage.removeListener(window[MESSAGE_LISTENER_KEY]);
  }

  if (window[STOP_EVENT_HANDLER_KEY]) {
    document.removeEventListener(STOP_EVENT, window[STOP_EVENT_HANDLER_KEY], true);
  }

  teardownExistingPicker();
  window[BOOTSTRAP_KEY] = true;

  function isReadableColor(value) {
    if (!value) return false;
    const normalized = String(value).trim().toLowerCase();
    return (
      normalized !== "transparent" &&
      normalized !== "rgba(0, 0, 0, 0)" &&
      normalized !== "inherit" &&
      normalized !== "initial"
    );
  }

  function pickFirstReadableValue(values, fallback = null) {
    for (const value of values) {
      if (isReadableColor(value) || (value && fallback === null)) {
        return value;
      }
    }
    return fallback;
  }

  function pickFirstDefinedValue(values, fallback = null) {
    for (const value of values) {
      if (value && String(value).trim()) {
        return value;
      }
    }
    return fallback;
  }

  function parseColor(value) {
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
  }

  function toRgb(color) {
    if (!color) return null;
    return `rgb(${Math.round(color.r)}, ${Math.round(color.g)}, ${Math.round(color.b)})`;
  }

  function toRgba(color, alpha) {
    if (!color) return null;
    return `rgba(${Math.round(color.r)}, ${Math.round(color.g)}, ${Math.round(color.b)}, ${alpha})`;
  }

  function readRadius(element) {
    return getComputedStyle(element).borderRadius || "12px";
  }

  function applyOverlayColorSystem(node) {
    node.style.border = "2px solid transparent";
    node.style.borderColor = "#0f766e";
    node.style.backgroundColor = "rgba(15, 118, 110, 0.14)";

    if (SUPPORTS_DISPLAY_P3) {
      node.style.borderColor = "color(display-p3 0.11 0.49 0.45 / 0.96)";
      node.style.backgroundColor = "color(display-p3 0.11 0.49 0.45 / 0.18)";
    }

    if (SUPPORTS_SMOOTH_CORNER) {
      node.style.setProperty("corner-shape", "superellipse(0.6)");
    }
  }

  function softenColor(value, alpha, fallback) {
    const parsed = parseColor(value);
    if (!parsed) {
      return fallback;
    }
    return toRgba(parsed, alpha);
  }

  function findCanvasGray() {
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
  }

  function findAccentValue() {
    const selected = document.querySelector(`[${SELECTED_ATTR}="1"]`);
    const accentCandidate =
      selected?.querySelector?.("button, [role='button'], a[href], input, textarea") ||
      document.querySelector("button, [role='button'], a[href], input, textarea");

    if (!accentCandidate) {
      return null;
    }

    const style = getComputedStyle(accentCandidate);
    return pickFirstReadableValue(
      [
        style.backgroundColor,
        style.borderColor,
        style.color,
        style.caretColor,
      ],
      null,
    );
  }

  function extractPageTheme(target) {
    const rootStyle = getComputedStyle(document.documentElement);
    const bodyStyle = getComputedStyle(document.body || document.documentElement);
    const targetStyle = getComputedStyle(target);
    const faviconNode = document.querySelector("link[rel*='icon']");
    const accent = findAccentValue();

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
          [accent, targetStyle.borderColor, targetStyle.color],
          "rgb(15, 15, 16)",
        ),
        accentStrong: pickFirstReadableValue(
          [accent, targetStyle.color, bodyStyle.color],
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
  }

  function buildSelector(element) {
    if (!(element instanceof Element)) return null;

    const parts = [];
    let current = element;

    while (current && current.nodeType === Node.ELEMENT_NODE && current !== document.body) {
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
  }

  function stopPicker(reason) {
    const controller = window[CONTROLLER_KEY];
    if (!controller) {
      removePickerArtifacts();
      return;
    }

    document.removeEventListener("mousemove", controller.onMove, true);
    document.removeEventListener("click", controller.onClick, true);
    document.removeEventListener("keydown", controller.onKeyDown, true);
    window.clearTimeout(controller.timeoutId);
    controller.overlay.remove();
    controller.hint.remove();
    delete window[CONTROLLER_KEY];
    removePickerArtifacts();

    if (reason === "cancelled") {
      chrome.runtime.sendMessage({
        type: "picker:cancelled",
      });
    }

    if (reason === "timed-out") {
      chrome.runtime.sendMessage({
        type: "picker:timed-out",
      });
    }

    if (reason === "stopped") {
      chrome.runtime.sendMessage({
        type: "picker:stopped",
      });
    }
  }

  function isIgnoredTarget(element) {
    return Boolean(
      element?.closest?.(
        `[${FLOATING_HOST_ATTR}="1"], [${FLOATING_OVERLAY_ATTR}="1"], [${FLOATING_LABEL_ATTR}="1"]`,
      ),
    );
  }

  function startPicker(mode) {
    if (window[CONTROLLER_KEY]) {
      return { ok: true, status: "already-active" };
    }

    document.dispatchEvent(new CustomEvent(STOP_EVENT, { detail: { reason: "stopped" } }));

    const overlay = document.createElement("div");
    overlay.setAttribute(OVERLAY_ATTR, "1");
    Object.assign(overlay.style, {
      position: "fixed",
      zIndex: "2147483647",
      pointerEvents: "none",
      borderRadius: "12px",
      boxSizing: "border-box",
      display: "none",
    });
    applyOverlayColorSystem(overlay);

    const hint = document.createElement("div");
    hint.setAttribute(HINT_ATTR, "1");
    hint.textContent =
      mode === "full-browser-controller"
        ? "Full browser controller enabled. Click an element to select it. Press Esc to cancel."
        : "Current page capture only. Click an element to select it. Press Esc to cancel.";

    Object.assign(hint.style, {
      position: "fixed",
      zIndex: "2147483647",
      top: "16px",
      right: "16px",
      maxWidth: "320px",
      padding: "12px 14px",
      background: "rgba(17, 24, 39, 0.94)",
      color: "#f8fafc",
      borderRadius: "14px",
      fontFamily: "\"Avenir Next\", \"Segoe UI\", sans-serif",
      fontSize: "13px",
      lineHeight: "1.4",
      boxShadow: "0 16px 40px rgba(15, 23, 42, 0.28)",
    });

    const clearPrevious = () => {
      document
        .querySelectorAll(`[${SELECTED_ATTR}="1"]`)
        .forEach((node) => {
          node.removeAttribute(SELECTED_ATTR);
          node.removeAttribute(SELECTION_ID_ATTR);
        });
    };

    const highlight = (element) => {
      if (!(element instanceof Element)) {
        overlay.style.display = "none";
        return;
      }

      const rect = element.getBoundingClientRect();
      overlay.style.display = "block";
      overlay.style.left = `${rect.left}px`;
      overlay.style.top = `${rect.top}px`;
      overlay.style.width = `${rect.width}px`;
      overlay.style.height = `${rect.height}px`;
      overlay.style.borderRadius = readRadius(element);
    };

    const onMove = (event) => {
      const target =
        event.target instanceof Element
          ? event.target
          : document.elementFromPoint(event.clientX, event.clientY);
      if (isIgnoredTarget(target)) {
        overlay.style.display = "none";
        return;
      }
      highlight(target);
    };

    const onClick = (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target || isIgnoredTarget(target)) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      clearPrevious();
      const selectionId = crypto.randomUUID();
      target.setAttribute(SELECTED_ATTR, "1");
      target.setAttribute(SELECTION_ID_ATTR, selectionId);

      const rect = target.getBoundingClientRect();
      const selection = {
        selectionId,
        mode,
        url: location.href,
        title: document.title,
        host: location.host,
        selector: buildSelector(target),
        tagName: target.tagName.toLowerCase(),
        textPreview: (target.innerText || "").trim().slice(0, 4000),
        htmlSnippet: target.outerHTML.slice(0, 12000),
        pageTheme: extractPageTheme(target),
        rect: {
          x: window.scrollX + rect.left,
          y: window.scrollY + rect.top,
          width: rect.width,
          height: rect.height,
        },
      };

      chrome.runtime.sendMessage({
        type: "picker:selected",
        selection,
      });

      stopPicker("selected");
    };

    const onKeyDown = (event) => {
      if (event.key !== "Escape") {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      stopPicker("cancelled");
    };

    document.documentElement.appendChild(overlay);
    document.documentElement.appendChild(hint);
    document.addEventListener("mousemove", onMove, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKeyDown, true);

    const timeoutId = window.setTimeout(() => {
      stopPicker("timed-out");
    }, 20000);

    window[CONTROLLER_KEY] = {
      overlay,
      hint,
      onMove,
      onClick,
      onKeyDown,
      timeoutId,
    };

    return { ok: true, status: "started" };
  }

  const onForceStopEvent = (event) => {
    const reason = event instanceof CustomEvent ? event.detail?.reason || "stopped" : "stopped";
    stopPicker(reason);
  };

  const onMessage = (message, sender, sendResponse) => {
    if (message?.type === "picker:start") {
      sendResponse(startPicker(message.mode));
      return false;
    }

    if (message?.type === "picker:stop") {
      stopPicker("stopped");
      sendResponse({ ok: true, status: "stopped" });
      return false;
    }

    if (message?.type === "picker:cleanup") {
      stopPicker("stopped");
      removePickerArtifacts();
      sendResponse({ ok: true, status: "cleaned" });
      return false;
    }

    if (message?.type === "float-picker:suspend") {
      stopPicker("stopped");
      removePickerArtifacts();
      sendResponse({ ok: true, status: "suspended" });
      return false;
    }

    return false;
  };

  window[STOP_EVENT_HANDLER_KEY] = onForceStopEvent;
  document.addEventListener(STOP_EVENT, onForceStopEvent, true);
  window[MESSAGE_LISTENER_KEY] = onMessage;
  chrome.runtime.onMessage.addListener(onMessage);
})();
