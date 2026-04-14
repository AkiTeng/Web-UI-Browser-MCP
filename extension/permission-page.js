const captureToggle = document.getElementById("capture-current-page-toggle");
const fullControlToggle = document.getElementById("full-browser-controller-toggle");
const startPickerButton = document.getElementById("start-picker-button");
const clearSelectionButton = document.getElementById("clear-selection-button");
const modeSummary = document.getElementById("mode-summary");
const bridgeSummary = document.getElementById("bridge-summary");
const statusMessage = document.getElementById("status-message");
const bridgeMessage = document.getElementById("bridge-message");
const selectionStatePill = document.getElementById("selection-state-pill");
const selectionEmptyState = document.getElementById("selection-empty-state");
const selectionBody = document.getElementById("selection-body");
const selectionSelector = document.getElementById("selection-selector");
const selectionTag = document.getElementById("selection-tag");
const selectionUrl = document.getElementById("selection-url");
const selectionText = document.getElementById("selection-text");
const downloadSelectionButton = document.getElementById("download-selection-button");
let currentState = null;

function sendMessage(message) {
  return chrome.runtime.sendMessage(message);
}

async function ensureFullBrowserPermissions() {
  const permissionRequest = {
    permissions: ["tabs"],
    origins: ["<all_urls>"],
  };

  const alreadyGranted = await chrome.permissions.contains(permissionRequest);
  if (alreadyGranted) {
    return true;
  }

  try {
    return await chrome.permissions.request(permissionRequest);
  } catch {
    return false;
  }
}

function summarizeMode(state) {
  if (state.captureCurrentPageOnly && state.fullBrowserController) {
    return "Current page + full browser";
  }

  if (state.fullBrowserController) {
    return "Full browser controller";
  }

  if (state.captureCurrentPageOnly) {
    return "Current page only";
  }

  return "None";
}

function pickInteractiveAccent(theme) {
  const colors = theme?.colors || {};
  return (
    colors.accentStrong ||
    colors.ink ||
    colors.accent ||
    "rgb(15, 15, 16)"
  );
}

function normalizeFontFamily(fontFamily) {
  const value = String(fontFamily || "").trim().toLowerCase();
  if (!value) {
    return '"Inter", "Inter var", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  }

  if (value.includes("inter")) {
    return '"Inter", "Inter var", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  }

  return fontFamily;
}

function sanitizeFileSegment(value, fallback = "selection") {
  const normalized = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || fallback;
}

function decodeBase64ToUint8Array(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function formatSummarySection(title, entries) {
  const lines = Object.entries(entries || {})
    .filter(([, value]) => value)
    .map(([key, value]) => `- ${key}: ${value}`);

  if (!lines.length) {
    return `## ${title}\n\n- none`;
  }

  return `## ${title}\n\n${lines.join("\n")}`;
}

function toKebabCase(value) {
  return String(value || "")
    .replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
    .replace(/^-/, "");
}

function buildStyleSnippetCss(payload) {
  const styleSummary = payload.inspectedSelection?.styleSummary || {};
  const declarations = Object.entries(styleSummary)
    .flatMap(([, entries]) => Object.entries(entries || {}))
    .filter(([, value]) => value)
    .map(([property, value]) => `  ${toKebabCase(property)}: ${value};`);

  const selector =
    payload.inspectedSelection?.classes?.length
      ? `.${payload.inspectedSelection.classes[0]}`
      : ".captured-component";

  return [
    "/* Generated from captured computed styles */",
    `${selector} {`,
    declarations.join("\n"),
    "}",
    "",
  ].join("\n");
}

function buildZipFileName(payload) {
  const host = sanitizeFileSegment(
    payload.latestSelection?.host || payload.pageTheme?.host || payload.page?.url || "page",
    "page",
  );
  const timestamp = String(payload.exportedAt || new Date().toISOString()).replace(/[:.]/g, "-");
  return `web-ui-capture-${host}-${timestamp}.zip`;
}

function buildSummaryMarkdown(payload) {
  const inspected = payload.inspectedSelection || {};
  const summary = inspected.styleSummary || {};
  const interaction = inspected.interactionSummary || {};
  const interactiveElements = inspected.interactiveElements || [];
  const interactionProbes = payload.interactionProbes || {};
  const resources = payload.resources || {};
  const externalResources = resources.external || [];
  const inlineSvgs = resources.inlineSvgs || [];
  const downloadedCount = externalResources.filter((item) => item.ok).length;

  return [
    "# Web UI Capture",
    "",
    `- exportedAt: ${payload.exportedAt}`,
    `- page: ${payload.page?.title || "Unknown"} (${payload.page?.url || "-"})`,
    `- selector: ${payload.latestSelection?.selector || "-"}`,
    `- tagName: ${inspected.tagName || payload.latestSelection?.tagName || "-"}`,
    `- viewportRect: ${JSON.stringify(inspected.rectViewport || payload.latestSelection?.rect || null)}`,
    `- interactionKinds: ${(interaction.interactionKinds || []).join(", ") || "none"}`,
    `- interactionProbeCount: ${interactionProbes.probeCount || 0}`,
    `- downloadedResources: ${downloadedCount}`,
    `- inlineSvgs: ${inlineSvgs.length}`,
    payload.captureWarning ? `- warning: ${payload.captureWarning}` : null,
    interactionProbes.error ? `- interactionProbeError: ${interactionProbes.error}` : null,
    "",
    "## Export Files",
    "",
    "- component.html: raw captured DOM fragment from the live page",
    "- component-standalone.html: standalone replay file with inline styles, embedded fonts, and same-file interaction overlays",
    "- interaction-probes.json: clicked safe interactive children and captured same-page layers",
    "- interaction-probes/*-standalone.html: visual previews for captured secondary layers",
    "",
    formatSummarySection("Typography", summary.typography),
    "",
    formatSummarySection("Appearance", summary.appearance),
    "",
    formatSummarySection("Layout", summary.layout),
    "",
    formatSummarySection("Sizing", summary.sizing),
    "",
    formatSummarySection("Spacing", summary.spacing),
    "",
    "## Interaction",
    "",
    `- rootCursor: ${interaction.rootCursor || "default"}`,
    `- interactiveDescendantCount: ${interaction.interactiveDescendantCount || 0}`,
    `- hasInlineHandlers: ${interaction.hasInlineHandlers ? "yes" : "no"}`,
    "",
    "## Interactive Elements",
    "",
    interactiveElements.length
      ? interactiveElements
          .map((item) =>
            `- [${item.kind}] ${item.tagName} ${item.selector || ""} ${item.text ? `=> ${item.text}` : ""}`.trim(),
          )
          .join("\n")
      : "- none",
    "",
    "## Resources",
    "",
    externalResources.length
      ? externalResources
          .map((item) =>
            `- [${item.kind}] ${item.fileName || item.url} ${item.ok ? "(downloaded)" : `(skipped: ${item.reason || "unknown"})`}`,
          )
          .join("\n")
      : "- none",
    "",
  ].join("\n");
}

function guessFontFormat(fileName) {
  const extension = String(fileName || "")
    .split(".")
    .pop()
    ?.toLowerCase();

  if (extension === "woff2") return "woff2";
  if (extension === "woff") return "woff";
  if (extension === "ttf") return "truetype";
  if (extension === "otf") return "opentype";
  return extension || "woff2";
}

function buildFontFaceCss(inspected, payload) {
  const downloadedFontMap = new Map(
    (payload.resources?.external || [])
      .filter((resource) => resource.kind === "font" && resource.ok && resource.fileName && resource.url)
      .map((resource) => [
        resource.url,
        {
          relativePath: `resources/fonts/${resource.fileName}`,
          dataUrl:
            resource.dataBase64 && resource.mimeType
              ? `data:${resource.mimeType};base64,${resource.dataBase64}`
              : null,
        },
      ]),
  );

  const emittedAliases = new Set();

  return (inspected.fontFaces || [])
    .flatMap((fontFace) => {
      const sources = (fontFace.srcUrls || [])
        .map((url) => downloadedFontMap.get(url))
        .filter(Boolean)
        .map((entry) => {
          const sourceUrl = entry.dataUrl || entry.relativePath;
          const format = guessFontFormat(entry.relativePath);
          return `url("${sourceUrl}") format("${format}")`;
        });

      if (!sources.length) {
        return [];
      }

      const rawFamily = String(fontFace.family || "").trim();
      const normalizedFamily = rawFamily.replace(/^['"]|['"]$/g, "");
      const aliases = Array.from(
        new Set([rawFamily, `"${normalizedFamily}"`, normalizedFamily, normalizedFamily.toLowerCase()]).values(),
      ).filter(Boolean);

      return aliases
        .filter((family) => {
          const key = `${family}__${fontFace.weight || "400"}__${fontFace.style || "normal"}`;
          if (emittedAliases.has(key)) {
            return false;
          }
          emittedAliases.add(key);
          return true;
        })
        .map((family) => {
          const declarations = [
            `font-family: ${family};`,
            `src: ${sources.join(", ")};`,
            `font-style: ${fontFace.style || "normal"};`,
            `font-weight: ${fontFace.weight || "400"};`,
            fontFace.stretch ? `font-stretch: ${fontFace.stretch};` : "",
            `font-display: ${fontFace.display || "swap"};`,
          ]
            .filter(Boolean)
            .join(" ");

          return `@font-face { ${declarations} }`;
        });
    })
    .join("\n");
}

function buildPseudoCss(pseudoStyles) {
  return (pseudoStyles || [])
    .map((item) => {
      const selector = `[data-web-ui-capture-node="${item.nodeIndex}"]${item.pseudo}`;
      const declarations = Object.entries(item.declarations || {})
        .filter(([, value]) => value)
        .map(([property, value]) => `${property}: ${value};`)
        .join(" ");

      if (!declarations) {
        return "";
      }

      return `${selector} { ${declarations} }`;
    })
    .filter(Boolean)
    .join("\n");
}

function buildScopedPseudoCss(scopeSelector, pseudoStyles) {
  return (pseudoStyles || [])
    .map((item) => {
      const selector = `${scopeSelector} [data-web-ui-capture-node="${item.nodeIndex}"]${item.pseudo}`;
      const declarations = Object.entries(item.declarations || {})
        .filter(([, value]) => value)
        .map(([property, value]) => `${property}: ${value};`)
        .join(" ");

      if (!declarations) {
        return "";
      }

      return `${selector} { ${declarations} }`;
    })
    .filter(Boolean)
    .join("\n");
}

function buildStandaloneDocument(payload) {
  const inspected = payload.inspectedSelection || {};
  const theme = payload.latestSelection?.pageTheme || payload.pageTheme || {};
  const colors = theme.colors || {};
  const rootRect = inspected.rectViewport || payload.latestSelection?.rect || {};
  const rootHtml =
    inspected.standaloneHTML ||
    inspected.outerHTML ||
    payload.latestSelection?.htmlSnippet ||
    "";
  const bodyFontFamily =
    normalizeFontFamily(
      inspected.styleSummary?.typography?.["font-family"] ||
        theme.fontFamily ||
        "sans-serif",
    );
  const bodyBackground = colors.pageBackground || colors.canvasGray || "#ffffff";
  const fontFaceCss = buildFontFaceCss(inspected, payload);
  const rootPseudoCss = buildScopedPseudoCss(".capture-root", inspected.pseudoStyles);

  const interactiveReplayProbes = (payload.interactionProbes?.probes || [])
    .flatMap((probe) => {
      if (!Number.isInteger(probe.nodeIndex)) {
        return [];
      }

      const variants =
        Array.isArray(probe.variants) && probe.variants.length
          ? probe.variants
          : [
              {
                triggerEvent: probe.triggerEvent || probe.action || "click",
                triggerRectRelativeToRoot: probe.triggerRectRelativeToRoot || null,
                triggerPresentation: probe.triggerPresentation || null,
                layers: probe.layers || [],
                stateChanged:
                  JSON.stringify(probe.beforeState || null) !==
                  JSON.stringify(probe.afterState || null),
              },
            ];

      return variants
        .map((variant, variantIndex) => {
          const layers = (variant.layers || [])
            .filter(
              (layer) =>
                layer.role === "dialog" || layer.role === "menu" || layer.role === "listbox",
            )
            .concat(
              (variant.layers || []).filter(
                (layer) =>
                  !(layer.role === "dialog" || layer.role === "menu" || layer.role === "listbox"),
              ),
            );

          const triggerPresentation =
            variant.triggerPresentation?.standaloneHtml &&
            (variant.stateChanged || layers.length)
              ? variant.triggerPresentation
              : null;

          return {
            probeId: `probe-${probe.index + 1}-${variant.triggerEvent || "click"}-${variantIndex + 1}`,
            nodeIndex: probe.nodeIndex,
            label:
              probe.text ||
              probe.ariaLabel ||
              probe.selector ||
              `Probe ${probe.index + 1}`,
            triggerEvent: variant.triggerEvent || probe.triggerEvent || probe.action || "click",
            triggerRectRelativeToRoot:
              variant.triggerRectRelativeToRoot || probe.triggerRectRelativeToRoot || null,
            triggerPresentation,
            layers,
          };
        })
        .filter((variant) => variant.layers.length || variant.triggerPresentation);
    });

  const replayScenePadding = interactiveReplayProbes.reduce(
    (padding, probe) => {
      for (const layer of probe.layers) {
        const relativeRect = layer.relativeToRoot || null;
        if (!relativeRect) {
          continue;
        }

        const leftOverflow = Math.max(0, -(relativeRect.x || 0));
        const topOverflow = Math.max(0, -(relativeRect.y || 0));
        const rightOverflow = Math.max(
          0,
          (relativeRect.x || 0) + (relativeRect.width || 0) - (rootRect.width || 0),
        );
        const bottomOverflow = Math.max(
          0,
          (relativeRect.y || 0) + (relativeRect.height || 0) - (rootRect.height || 0),
        );

        padding.left = Math.max(padding.left, Math.ceil(leftOverflow + 24));
        padding.top = Math.max(padding.top, Math.ceil(topOverflow + 24));
        padding.right = Math.max(padding.right, Math.ceil(rightOverflow + 24));
        padding.bottom = Math.max(padding.bottom, Math.ceil(bottomOverflow + 24));
      }

      return padding;
    },
    { top: 24, right: 24, bottom: 24, left: 24 },
  );

  const interactionTemplateCss = interactiveReplayProbes
    .flatMap((probe) => {
      const cssBlocks = [];
      if (probe.triggerPresentation?.pseudoStyles) {
        cssBlocks.push(
          buildScopedPseudoCss(
            `[data-trigger-key="${probe.probeId}-trigger"]`,
            probe.triggerPresentation.pseudoStyles,
          ),
        );
      }
      for (const [layerIndex, layer] of probe.layers.entries()) {
        cssBlocks.push(
          buildScopedPseudoCss(
            `[data-layer-key="${probe.probeId}-layer-${layerIndex + 1}"]`,
            layer.pseudoStyles,
          ),
        );
      }
      return cssBlocks;
    })
    .filter(Boolean)
    .join("\n");

  const interactionTemplatesHtml = interactiveReplayProbes
    .map((probe) => {
      const triggerHtml = probe.triggerPresentation?.standaloneHtml
        ? [
            `<div class="capture-replay-trigger" data-trigger-key="${probe.probeId}-trigger" hidden>`,
            `<div class="capture-trigger-surface">${probe.triggerPresentation.standaloneHtml}</div>`,
            "</div>",
          ].join("")
        : "";

      const layersHtml = probe.layers
        .map((layer, layerIndex) => {
          const key = `${probe.probeId}-layer-${layerIndex + 1}`;
          return [
            `<section class="capture-replay-layer" data-layer-key="${key}" hidden>`,
            `<div class="capture-layer-surface">${layer.standaloneHtml || layer.htmlSnippet || ""}</div>`,
            "</section>",
          ].join("");
        })
        .join("");

      return [
        `<template id="capture-template-${probe.probeId}">`,
        triggerHtml,
        layersHtml,
        "</template>",
      ].join("");
    })
    .join("");

  const replayManifestJson = JSON.stringify(
    interactiveReplayProbes.map((probe) => ({
      probeId: probe.probeId,
      nodeIndex: probe.nodeIndex,
      label: probe.label,
      triggerEvent: probe.triggerEvent,
      triggerRectRelativeToRoot: probe.triggerRectRelativeToRoot,
      hasTriggerPresentation: Boolean(probe.triggerPresentation?.standaloneHtml),
      layers: probe.layers.map((layer, layerIndex) => ({
        key: `${probe.probeId}-layer-${layerIndex + 1}`,
        rectViewport: layer.rectViewport || null,
        relativeToRoot: layer.relativeToRoot || null,
        offsetFromTrigger: layer.offsetFromTrigger || null,
      })),
    })),
  );

  return [
    "<!doctype html>",
    "<html>",
    "<head>",
    '<meta charset="UTF-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `<title>${payload.page?.title || "Captured Component"} - Captured Component</title>`,
    "<style>",
    fontFaceCss,
    `html, body { margin: 0; padding: 0; background: ${bodyBackground}; font-family: ${bodyFontFamily}; font-synthesis: none; }`,
    "body { padding: 24px; }",
    `.capture-scene { position: relative; display: inline-block; isolation: isolate; padding: ${replayScenePadding.top}px ${replayScenePadding.right}px ${replayScenePadding.bottom}px ${replayScenePadding.left}px; }`,
    ".capture-root-wrap { position: relative; z-index: 1; display: inline-block; }",
    ".capture-root { position: relative; display: inline-block; }",
    '.capture-root [data-web-ui-capture-node][role="button"], .capture-root button[data-web-ui-capture-node], .capture-root [data-web-ui-capture-node][aria-haspopup], .capture-root [data-web-ui-capture-node][aria-controls] { cursor: pointer; }',
    ".capture-root [data-web-ui-probe-trigger='1'] { outline: none; }",
    ".capture-root [data-web-ui-probe-trigger='1']:hover { box-shadow: inset 0 0 0 1px rgba(15, 15, 16, 0.08); }",
    ".capture-layer-host { position: absolute; inset: 0; z-index: 20; pointer-events: none; }",
    ".capture-layer-host[data-open='1'] { pointer-events: auto; }",
    ".capture-replay-trigger[hidden], .capture-replay-layer[hidden] { display: none; }",
    ".capture-replay-trigger, .capture-replay-layer { position: absolute; display: inline-block; opacity: 0; }",
    ".capture-replay-trigger { z-index: 24; pointer-events: none; transition: opacity 120ms ease; }",
    ".capture-replay-layer { z-index: 22; pointer-events: auto; transform: translateY(4px) scale(0.985); transform-origin: top center; transition: opacity 140ms ease, transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1); }",
    ".capture-replay-trigger[data-entered='1'], .capture-replay-layer[data-entered='1'] { opacity: 1; transform: translateY(0) scale(1); }",
    ".capture-trigger-surface { display: inline-block; }",
    ".capture-layer-surface { display: inline-block; }",
    rootPseudoCss,
    interactionTemplateCss,
    "</style>",
    "</head>",
    "<body>",
    '<div class="capture-scene" id="capture-scene">',
    '<div class="capture-root-wrap" id="capture-root-wrap">',
    `<div class="capture-root" id="capture-root">${rootHtml}</div>`,
    "</div>",
    '<div class="capture-layer-host" id="capture-layer-host"></div>',
    "</div>",
    interactionTemplatesHtml,
    "<script>",
    `const __captureReplayManifest = ${replayManifestJson};`,
    `const __captureScenePadding = ${JSON.stringify(replayScenePadding)};`,
    `(() => {
      const HOVER_CLOSE_DELAY = 120;
      const root = document.getElementById("capture-root");
      const scene = document.getElementById("capture-scene");
      const layerHost = document.getElementById("capture-layer-host");
      if (!root || !scene || !layerHost) return;

      let activeProbeId = null;
      let closeTimer = null;

      const clearCloseTimer = () => {
        if (closeTimer) {
          window.clearTimeout(closeTimer);
          closeTimer = null;
        }
      };

      const closeReplay = () => {
        clearCloseTimer();
        activeProbeId = null;
        layerHost.dataset.open = "0";
        layerHost.replaceChildren();
      };

      const scheduleClose = () => {
        clearCloseTimer();
        closeTimer = window.setTimeout(() => {
          closeReplay();
        }, HOVER_CLOSE_DELAY);
      };

      const placeTriggerOverlay = (triggerNode, probeMeta, trigger) => {
        const sceneRect = scene.getBoundingClientRect();
        const triggerRect = trigger.getBoundingClientRect();
        triggerNode.style.left = Math.round(triggerRect.left - sceneRect.left) + "px";
        triggerNode.style.top = Math.round(triggerRect.top - sceneRect.top) + "px";
        triggerNode.hidden = false;
      };

      const placeLayer = (layerNode, layerMeta, trigger) => {
        const sceneRect = scene.getBoundingClientRect();
        const triggerRect = trigger.getBoundingClientRect();
        const fallbackX = (__captureScenePadding.left || 0) + (layerMeta.relativeToRoot?.x || 0);
        const fallbackY = (__captureScenePadding.top || 0) + (layerMeta.relativeToRoot?.y || 0);
        const anchoredX =
          layerMeta.offsetFromTrigger
            ? triggerRect.left - sceneRect.left + layerMeta.offsetFromTrigger.x
            : fallbackX;
        const anchoredY =
          layerMeta.offsetFromTrigger
            ? triggerRect.top - sceneRect.top + layerMeta.offsetFromTrigger.y
            : fallbackY;

        layerNode.style.left = Math.round(anchoredX) + "px";
        layerNode.style.top = Math.round(anchoredY) + "px";
        layerNode.hidden = false;
      };

      const openReplay = (probe, trigger) => {
        const template = document.getElementById("capture-template-" + probe.probeId);
        if (!(template instanceof HTMLTemplateElement)) return;

        clearCloseTimer();
        activeProbeId = probe.probeId;
        const fragment = template.content.cloneNode(true);
        const triggerOverlay = fragment.querySelector(".capture-replay-trigger");
        if (triggerOverlay) {
          placeTriggerOverlay(triggerOverlay, probe, trigger);
        }
        const layerNodes = Array.from(fragment.querySelectorAll(".capture-replay-layer"));
        for (const layerNode of layerNodes) {
          const layerKey = layerNode.getAttribute("data-layer-key");
          const layerMeta = (probe.layers || []).find((item) => item.key === layerKey);
          if (!layerMeta) continue;
          placeLayer(layerNode, layerMeta, trigger);
        }
        layerHost.replaceChildren(fragment);
        layerHost.dataset.open = "1";
        requestAnimationFrame(() => {
          layerHost
            .querySelectorAll(".capture-replay-trigger, .capture-replay-layer")
            .forEach((node) => {
              node.dataset.entered = "1";
            });
        });
      };

      layerHost.addEventListener("mouseenter", () => {
        clearCloseTimer();
      });
      layerHost.addEventListener("mouseleave", () => {
        if (activeProbeId) {
          scheduleClose();
        }
      });

      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") closeReplay();
      });
      document.addEventListener("click", (event) => {
        if (!activeProbeId) return;
        if (scene.contains(event.target)) return;
        closeReplay();
      });

      for (const probe of __captureReplayManifest) {
        const trigger = root.querySelector('[data-web-ui-capture-node="' + probe.nodeIndex + '"]');
        if (!trigger) continue;
        trigger.setAttribute("data-web-ui-probe-trigger", "1");

        if (probe.triggerEvent === "hover") {
          trigger.addEventListener("mouseenter", () => {
            openReplay(probe, trigger);
          });
          trigger.addEventListener("mouseleave", () => {
            scheduleClose();
          });
          trigger.addEventListener("focus", () => {
            openReplay(probe, trigger);
          });
          trigger.addEventListener("blur", () => {
            scheduleClose();
          });
          continue;
        }

        if (probe.triggerEvent === "focus") {
          trigger.addEventListener("focus", () => {
            openReplay(probe, trigger);
          });
          trigger.addEventListener("blur", () => {
            scheduleClose();
          });
          continue;
        }

        trigger.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (activeProbeId === probe.probeId) {
            closeReplay();
            return;
          }
          openReplay(probe, trigger);
        });
      }
    })();`,
    "</script>",
    "</body>",
    "</html>",
  ]
    .filter(Boolean)
    .join("");
}

function buildInteractionLayerDocument(layer, payload) {
  const inspected = payload.inspectedSelection || {};
  const theme = payload.latestSelection?.pageTheme || payload.pageTheme || {};
  const colors = theme.colors || {};
  const bodyFontFamily =
    normalizeFontFamily(
      inspected.styleSummary?.typography?.["font-family"] ||
        theme.fontFamily ||
        "sans-serif",
    );
  const bodyBackground = colors.pageBackground || colors.canvasGray || "#ffffff";
  const fontFaceCss = buildFontFaceCss(inspected, payload);
  const pseudoCss = buildPseudoCss(layer?.pseudoStyles);
  const rootHtml = layer?.standaloneHtml || layer?.htmlSnippet || "";

  return [
    "<!doctype html>",
    "<html>",
    "<head>",
    '<meta charset="UTF-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `<title>${payload.page?.title || "Captured Interaction Layer"} - Interaction Layer</title>`,
    "<style>",
    fontFaceCss,
    `html, body { margin: 0; padding: 0; background: ${bodyBackground}; font-family: ${bodyFontFamily}; }`,
    "body { padding: 24px; }",
    ".capture-root { display: inline-block; }",
    pseudoCss,
    "</style>",
    "</head>",
    "<body>",
    `<div class="capture-root">${rootHtml}</div>`,
    "</body>",
    "</html>",
  ]
    .filter(Boolean)
    .join("");
}

async function loadImage(url) {
  return await new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Failed to load screenshot for cropping."));
    image.src = url;
  });
}

async function cropSelectionScreenshot(dataUrl, rectViewport, devicePixelRatio = 1) {
  if (!dataUrl || !rectViewport) {
    return null;
  }

  const image = await loadImage(dataUrl);
  const scale = Number(devicePixelRatio) > 0 ? Number(devicePixelRatio) : 1;
  const shadow = String(rectViewport.boxShadow || "");
  const shadowNumbers = Array.from(shadow.matchAll(/-?\d+(?:\.\d+)?px/g)).map((match) =>
    Math.abs(Number.parseFloat(match[0])),
  );
  const inferredShadowPadding = shadowNumbers.length
    ? Math.max(...shadowNumbers.slice(-4))
    : 0;
  const padding = Math.max(24, Math.min(80, Math.ceil(inferredShadowPadding + 16)));
  const sx = Math.max(0, Math.round((rectViewport.x - padding) * scale));
  const sy = Math.max(0, Math.round((rectViewport.y - padding) * scale));
  const sw = Math.max(1, Math.round((rectViewport.width + padding * 2) * scale));
  const sh = Math.max(1, Math.round((rectViewport.height + padding * 2) * scale));
  const croppedWidth = Math.min(sw, image.width - sx);
  const croppedHeight = Math.min(sh, image.height - sy);

  if (croppedWidth <= 0 || croppedHeight <= 0) {
    return null;
  }

  const canvas = document.createElement("canvas");
  canvas.width = croppedWidth;
  canvas.height = croppedHeight;
  const context = canvas.getContext("2d");
  context.drawImage(
    image,
    sx,
    sy,
    croppedWidth,
    croppedHeight,
    0,
    0,
    croppedWidth,
    croppedHeight,
  );

  return await new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

async function blobToUint8Array(blob) {
  if (!blob) {
    return null;
  }
  return new Uint8Array(await blob.arrayBuffer());
}

function createCrc32Table() {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
}

const CRC32_TABLE = createCrc32Table();

function crc32(bytes) {
  let value = 0xffffffff;
  for (const byte of bytes) {
    value = CRC32_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  }
  return (value ^ 0xffffffff) >>> 0;
}

function getDosDateTime(dateInput) {
  const date = new Date(dateInput || Date.now());
  const year = Math.max(1980, date.getFullYear());
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    Math.floor(date.getSeconds() / 2);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

function concatUint8Arrays(chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}

function createStoredZip(files) {
  const encoder = new TextEncoder();
  const localFiles = [];
  const centralDirectory = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const dataBytes = file.data;
    const { dosTime, dosDate } = getDosDateTime(file.lastModified);
    const crc = crc32(dataBytes);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const localView = new DataView(localHeader.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0, true);
    localView.setUint16(8, 0, true);
    localView.setUint16(10, dosTime, true);
    localView.setUint16(12, dosDate, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, dataBytes.length, true);
    localView.setUint32(22, dataBytes.length, true);
    localView.setUint16(26, nameBytes.length, true);
    localView.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(centralHeader.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, dosTime, true);
    centralView.setUint16(14, dosDate, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, dataBytes.length, true);
    centralView.setUint32(24, dataBytes.length, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localFiles.push(localHeader, dataBytes);
    centralDirectory.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralDirectory.reduce((sum, chunk) => sum + chunk.length, 0);
  const endRecord = new Uint8Array(22);
  const endView = new DataView(endRecord.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);
  endView.setUint16(20, 0, true);

  return new Blob(
    [concatUint8Arrays([...localFiles, ...centralDirectory, endRecord])],
    { type: "application/zip" },
  );
}

async function downloadCaptureZip(payload) {
  const files = [];
  const encoder = new TextEncoder();
  const payloadForJson = {
    ...payload,
    screenshotDataUrl: undefined,
  };

  files.push({
    name: "selection.json",
    data: encoder.encode(JSON.stringify(payloadForJson, null, 2)),
    lastModified: payload.exportedAt,
  });
  files.push({
    name: "summary.md",
    data: encoder.encode(buildSummaryMarkdown(payload)),
    lastModified: payload.exportedAt,
  });
  files.push({
    name: "component.html",
    data: encoder.encode(payload.inspectedSelection?.outerHTML || payload.latestSelection?.htmlSnippet || ""),
    lastModified: payload.exportedAt,
  });
  files.push({
    name: "component-standalone.html",
    data: encoder.encode(buildStandaloneDocument(payload)),
    lastModified: payload.exportedAt,
  });
  files.push({
    name: "style-summary.json",
    data: encoder.encode(
      JSON.stringify(
        {
          styleSummary: payload.inspectedSelection?.styleSummary || {},
          computedStyles: payload.inspectedSelection?.computedStyles || {},
          stateAttributes: payload.inspectedSelection?.stateAttributes || {},
          attributes: payload.inspectedSelection?.attributes || {},
        },
        null,
        2,
      ),
    ),
    lastModified: payload.exportedAt,
  });
  files.push({
    name: "style-snippet.css",
    data: encoder.encode(buildStyleSnippetCss(payload)),
    lastModified: payload.exportedAt,
  });
  files.push({
    name: "interaction.json",
    data: encoder.encode(
      JSON.stringify(
        {
          interactionSummary: payload.inspectedSelection?.interactionSummary || {},
          interactiveElements: payload.inspectedSelection?.interactiveElements || [],
          interactionProbes: payload.interactionProbes || {},
          eventAttributes: payload.inspectedSelection?.eventAttributes || {},
          stateAttributes: payload.inspectedSelection?.stateAttributes || {},
        },
        null,
        2,
      ),
    ),
    lastModified: payload.exportedAt,
  });
  files.push({
    name: "interaction-probes.json",
    data: encoder.encode(JSON.stringify(payload.interactionProbes || {}, null, 2)),
    lastModified: payload.exportedAt,
  });
  files.push({
    name: "resources/manifest.json",
    data: encoder.encode(
      JSON.stringify(
        {
          external: payload.resources?.external || [],
          inlineSvgs: payload.resources?.inlineSvgs || [],
        },
        null,
        2,
      ),
    ),
    lastModified: payload.exportedAt,
  });

  const screenshotBlob = await cropSelectionScreenshot(
    payload.screenshotDataUrl,
    {
      ...(payload.inspectedSelection?.rectViewport || {}),
      boxShadow: payload.inspectedSelection?.styleSummary?.appearance?.["box-shadow"] || "",
    },
    payload.inspectedSelection?.devicePixelRatio,
  );

  const screenshotBytes = await blobToUint8Array(screenshotBlob);
  if (screenshotBytes) {
    files.push({
      name: "component.png",
      data: screenshotBytes,
      lastModified: payload.exportedAt,
    });
  }

  for (const resource of payload.resources?.external || []) {
    if (!resource.ok || !resource.dataBase64 || !resource.fileName) {
      continue;
    }

    const folder =
      resource.kind === "font"
        ? "resources/fonts"
        : resource.kind === "favicon" || resource.kind === "mask-image"
          ? "resources/icons"
          : "resources/images";
    files.push({
      name: `${folder}/${resource.fileName}`,
      data: decodeBase64ToUint8Array(resource.dataBase64),
      lastModified: payload.exportedAt,
    });
  }

  for (const resource of payload.resources?.inlineSvgs || []) {
    if (!resource.content || !resource.fileName) {
      continue;
    }

    files.push({
      name: `resources/icons/${resource.fileName}`,
      data: encoder.encode(resource.content),
      lastModified: payload.exportedAt,
    });
  }

  for (const probe of payload.interactionProbes?.probes || []) {
    const variants =
      Array.isArray(probe.variants) && probe.variants.length
        ? probe.variants
        : [{ triggerEvent: probe.triggerEvent || probe.action || "click", layers: probe.layers || [] }];

    for (const [variantIndex, variant] of variants.entries()) {
      for (const [layerIndex, layer] of (variant.layers || []).entries()) {
        if (!layer?.htmlSnippet) {
          continue;
        }

        const variantLabel = sanitizeFileSegment(
          variant.triggerEvent || `variant-${variantIndex + 1}`,
          `variant-${variantIndex + 1}`,
        );

        files.push({
          name: `interaction-probes/probe-${probe.index + 1}-${variantLabel}-layer-${layerIndex + 1}.html`,
          data: encoder.encode(layer.htmlSnippet),
          lastModified: payload.exportedAt,
        });

        files.push({
          name: `interaction-probes/probe-${probe.index + 1}-${variantLabel}-layer-${layerIndex + 1}-standalone.html`,
          data: encoder.encode(buildInteractionLayerDocument(layer, payload)),
          lastModified: payload.exportedAt,
        });
      }
    }
  }

  const zipBlob = createStoredZip(files);
  const objectUrl = URL.createObjectURL(zipBlob);
  const fileName = buildZipFileName(payload);

  try {
    if (chrome.downloads?.download) {
      await chrome.downloads.download({
        url: objectUrl,
        filename: fileName,
        saveAs: false,
      });
    } else {
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
  } finally {
    setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 1000);
  }
}

function applyTheme(theme) {
  const root = document.documentElement;
  const colors = theme?.colors || {};
  const surface = theme?.surface || {};
  const interactiveAccent = pickInteractiveAccent(theme);

  root.style.setProperty("--bg", "#ffffff");
  root.style.setProperty("--panel", "#ffffff");
  root.style.setProperty("--panel-strong", "#ffffff");
  root.style.setProperty("--ink", colors.ink || "rgb(15, 15, 16)");
  root.style.setProperty("--muted", colors.muted || "rgba(15, 15, 16, 0.62)");
  root.style.setProperty("--accent", colors.accent || "rgb(15, 15, 16)");
  root.style.setProperty("--accent-strong", interactiveAccent);
  root.style.setProperty("--accent-ui", interactiveAccent);
  root.style.setProperty("--stroke", colors.stroke || "rgba(15, 15, 16, 0.08)");
  root.style.setProperty("--shadow", surface.shadow && surface.shadow !== "none" ? surface.shadow : "0 1px 2px rgba(15, 15, 16, 0.04)");
  root.style.setProperty("--theme-radius", surface.borderRadius && surface.borderRadius !== "0px" ? surface.borderRadius : "20px");
  root.style.setProperty(
    "--theme-font",
    normalizeFontFamily(theme?.fontFamily),
  );
}

function renderSelection(selection) {
  if (!selection) {
    selectionStatePill.textContent = "Empty";
    selectionEmptyState.hidden = false;
    selectionBody.hidden = true;
    clearSelectionButton.hidden = true;
    downloadSelectionButton.hidden = true;
    selectionSelector.textContent = "None yet";
    selectionTag.textContent = "-";
    selectionUrl.textContent = "-";
    selectionText.textContent = "-";
    return;
  }

  selectionStatePill.textContent = "Ready";
  selectionEmptyState.hidden = true;
  selectionBody.hidden = false;
  clearSelectionButton.hidden = false;
  downloadSelectionButton.hidden = false;
  selectionSelector.textContent = selection.selector || "Unknown";
  selectionTag.textContent = selection.tagName || "-";
  selectionUrl.textContent = selection.url || "-";
  selectionText.textContent = selection.textPreview || "-";
}

function renderState(state) {
  currentState = state;
  applyTheme(state.latestSelection?.pageTheme || state.pageTheme || null);
  captureToggle.checked = Boolean(state.captureCurrentPageOnly);
  fullControlToggle.checked = Boolean(state.fullBrowserController);
  modeSummary.textContent = summarizeMode(state);
  bridgeSummary.textContent =
    state.bridgeStatus === "connected" ? "Connected" : "Disconnected";
  startPickerButton.disabled =
    !state.captureCurrentPageOnly && !state.fullBrowserController && !state.pickerActive;
  startPickerButton.textContent = state.pickerActive ? "Stop UI Selection" : "Start UI Selection";
  downloadSelectionButton.textContent = "Download Capture ZIP";

  if (state.lastError) {
    statusMessage.textContent = state.lastError;
  } else if (state.pickerActive) {
    statusMessage.textContent =
      "UI selection is active for the current tab. Click one element or press Stop.";
  } else if (state.captureCurrentPageOnly && state.fullBrowserController) {
    statusMessage.textContent =
      "Current page capture and full browser controller are both enabled. Start UI Selection whenever you want to refresh the selection.";
  } else if (state.fullBrowserController) {
    statusMessage.textContent =
      "Full browser controller is enabled. Start UI selection from the active page.";
  } else if (state.captureCurrentPageOnly) {
    statusMessage.textContent =
      "Current page only mode is enabled. Use Start UI Selection on the active tab.";
  } else {
    statusMessage.textContent =
      "Enable current page capture or full browser controller to unlock UI selection.";
  }

  if (state.bridgeStatus === "connected") {
    bridgeMessage.textContent = state.bridgeLastSyncAt
      ? `Local bridge synced at ${state.bridgeLastSyncAt}.`
      : "Local bridge connected.";
  } else {
    bridgeMessage.textContent =
      state.bridgeError ||
      "Start the local MCP server to sync extension state on this machine.";
  }

  downloadSelectionButton.disabled = !state.latestSelection;
  renderSelection(state.latestSelection);
}

async function refreshState() {
  const response = await sendMessage({
    type: "state:get",
  });

  if (!response?.ok) {
    throw new Error(response?.error || "Failed to load extension state.");
  }

  renderState(response.state);
}

captureToggle.addEventListener("change", async () => {
  const response = await sendMessage({
    type: "state:set-capture-current-page-only",
    enabled: captureToggle.checked,
  });

  if (!response?.ok) {
    await refreshState();
    return;
  }

  renderState(response.state);
});

fullControlToggle.addEventListener("change", async () => {
  if (fullControlToggle.checked) {
    const granted = await ensureFullBrowserPermissions();
    if (!granted) {
      fullControlToggle.checked = false;
      statusMessage.textContent = "Full browser controller permission was denied.";
      return;
    }
  }

  const response = await sendMessage({
    type: "state:set-full-browser-controller",
    enabled: fullControlToggle.checked,
  });

  if (!response?.ok) {
    await refreshState();
    return;
  }

  renderState(response.state);
});

startPickerButton.addEventListener("click", async () => {
  const wasActive = Boolean(currentState?.pickerActive);
  const response = await sendMessage(
    wasActive
      ? {
          type: "picker:stop",
        }
      : {
          type: "picker:start",
        },
  );

  if (!response?.ok) {
    renderState(response.state || {});
    return;
  }

  renderState({
    ...response.state,
    lastError: null,
  });

  if (wasActive) {
    statusMessage.textContent = "UI selection stopped.";
    return;
  }

  statusMessage.textContent =
    "Picker started. Go back to the page and click an element. It will stop automatically after 20 seconds.";
  window.setTimeout(() => {
    window.close();
  }, 60);
});

clearSelectionButton.addEventListener("click", async () => {
  const response = await sendMessage({
    type: "state:clear-selection",
  });

  if (!response?.ok) {
    await refreshState();
    return;
  }

  renderState(response.state);
});

downloadSelectionButton.addEventListener("click", async () => {
  if (!currentState?.latestSelection) {
    statusMessage.textContent = "Select a UI component first, then download the captured info.";
    return;
  }

  downloadSelectionButton.disabled = true;
  downloadSelectionButton.textContent = "Building ZIP...";

  try {
    const response = await sendMessage({
      type: "selection:build-export",
    });

    if (!response?.ok || !response.payload) {
      throw new Error(
        response?.error ||
          response?.state?.lastError ||
          "Failed to build capture export.",
      );
    }

    await downloadCaptureZip(response.payload);
    statusMessage.textContent = "Capture ZIP downloaded.";
  } catch (error) {
    statusMessage.textContent = error instanceof Error ? error.message : String(error);
  } finally {
    downloadSelectionButton.disabled = !currentState?.latestSelection;
    downloadSelectionButton.textContent = "Download Capture ZIP";
  }
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "state:changed" && message.state) {
    renderState(message.state);
  }
});

refreshState().catch((error) => {
  statusMessage.textContent = error.message;
});
