import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { createPortal } from "preact/compat";
import { CloseIcon } from "./icons.jsx";

const SECONDARY_POPUP_OPEN_EVENT = "webui-floating-secondary-popup-open";
const STROKE_SIDE_KEYS = ["top", "right", "bottom", "left"];
const STROKE_SIDES_OPTIONS = ["all", "top", "bottom", "left", "right", "custom"];
const STROKE_LAYERS_VAR = "--webui-stroke-layers";
const EFFECTS_LAYERS_VAR = "--webui-effects-layers";
const EFFECTS_LAYER_TYPES = ["drop-shadow", "inner-shadow", "layer-blur", "background-blur"];
const EFFECTS_SHADOW_TYPES = new Set(["drop-shadow", "inner-shadow"]);
const EFFECTS_BLUR_TYPES = new Set(["layer-blur", "background-blur"]);
const FLOATING_POPUP_ENTER_DURATION = 200;
const FLOATING_POPUP_EXIT_DURATION = 100;
const CODE_FORMAT_OPTIONS = [
  { value: "css", label: "CSS" },
  { value: "ios-swiftui", label: "SwiftUI" },
  { value: "ios-uikit", label: "UIKit" },
  { value: "android-xml", label: "XML" },
];

function announceSecondaryPopupOpen(popupId) {
  if (!popupId || typeof document === "undefined") {
    return;
  }

  document.dispatchEvent(new CustomEvent(SECONDARY_POPUP_OPEN_EVENT, {
    detail: { popupId },
  }));
}

function getFloatingPortalContainer() {
  if (typeof document === "undefined") {
    return null;
  }

  const host = document.querySelector("[data-webui-float-host]");
  return host?.shadowRoot?.lastElementChild || null;
}

function blockInteractionEvent(event) {
  if (event.cancelable) {
    event.preventDefault();
  }
  event.stopPropagation();
  event.stopImmediatePropagation?.();
}

function blockNextDocumentClick() {
  const blockNextClick = (event) => {
    blockInteractionEvent(event);
  };

  document.addEventListener("click", blockNextClick, { capture: true, once: true });
  window.setTimeout(() => {
    document.removeEventListener("click", blockNextClick, true);
  }, 1000);
}

function isEventInsideColorPicker(event) {
  const path = typeof event.composedPath === "function" ? event.composedPath() : [];
  return path.some((entry) => entry?.classList?.contains?.("floating-inspector-color-picker"));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function useAnimatedVisibility(isOpen, enterDuration = FLOATING_POPUP_ENTER_DURATION, exitDuration = FLOATING_POPUP_EXIT_DURATION) {
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [animationState, setAnimationState] = useState(isOpen ? "initial" : "exit");

  useEffect(() => {
    let frameId = 0;
    let enterTimer = 0;
    let exitTimer = 0;

    if (isOpen) {
      setShouldRender(true);
      setAnimationState("initial");
      frameId = requestAnimationFrame(() => {
        setAnimationState("enter");
        enterTimer = window.setTimeout(() => {
          setAnimationState("entered");
        }, enterDuration);
      });
    } else if (shouldRender) {
      setAnimationState("exit");
      exitTimer = window.setTimeout(() => {
        setShouldRender(false);
      }, exitDuration);
    }

    return () => {
      if (frameId) {
        cancelAnimationFrame(frameId);
      }
      if (enterTimer) {
        window.clearTimeout(enterTimer);
      }
      if (exitTimer) {
        window.clearTimeout(exitTimer);
      }
    };
  }, [enterDuration, exitDuration, isOpen, shouldRender]);

  return { shouldRender, animationState };
}

function isZeroLike(value) {
  const normalized = String(value ?? "").trim().toLowerCase();
  return normalized === "" || normalized === "0" || normalized === "0px" || normalized === "0%";
}

function stripPxSuffix(value) {
  return String(value ?? "").trim().replace(/px$/i, "");
}

function numericCssDraft(value, fallback = "0") {
  const numeric = Number.parseFloat(stripPxSuffix(value));
  return Number.isFinite(numeric) ? String(Math.max(0, numeric)) : fallback;
}

function insertAtSelection(currentValue, input, insertedText) {
  const start = input.selectionStart ?? currentValue.length;
  const end = input.selectionEnd ?? currentValue.length;
  return `${currentValue.slice(0, start)}${insertedText}${currentValue.slice(end)}`;
}

function getSelectionStart(input, fallback) {
  return input.selectionStart ?? fallback;
}

function normalizeHue(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return 0;
  }

  return ((numeric % 360) + 360) % 360;
}

function hueFromPointerRatio(ratio) {
  return clamp(Math.round(ratio * 359), 0, 359);
}

function roundColorPercent(value) {
  return Math.round(value * 1000) / 10;
}

function roundDisplayNumber(value) {
  return Math.round(Number(value) || 0);
}

function hasUndefinedHsvHue(value) {
  return Number(value?.s) === 0 || Number(value?.v) === 0;
}

function hasUndefinedHslHue(value) {
  return Number(value?.s) === 0 || Number(value?.l) === 0 || Number(value?.l) === 100;
}

function preserveHueIfNeeded(previous, next) {
  return hasUndefinedHsvHue(next) ? { ...next, h: previous.h } : next;
}

function formatNumber(value, precision) {
  if (!Number.isFinite(value)) {
    return "";
  }

  return precision == null ? String(value) : value.toFixed(precision);
}

function formatTitleLabel(value) {
  const text = String(value ?? "");
  if (!text) {
    return text;
  }

  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
}

function toColorState(value) {
  const fallback = { hex: "#000000", alpha: "100" };
  const candidate = String(value ?? "").trim();
  if (!candidate || typeof document === "undefined") {
    return fallback;
  }

  const probe = document.createElement("div");
  probe.style.color = candidate;
  if (!probe.style.color) {
    return fallback;
  }

  document.documentElement.appendChild(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();

  const match = computed.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?/i);
  if (!match) {
    return fallback;
  }

  const toHex = (channel) => Number(channel).toString(16).padStart(2, "0");
  const alpha = match[4] == null ? 100 : Math.round(Number(match[4]) * 100);
  return {
    hex: `#${toHex(match[1])}${toHex(match[2])}${toHex(match[3])}`.toUpperCase(),
    alpha: String(clamp(alpha, 0, 100)),
  };
}

function normalizeHexDraft(value) {
  const cleaned = String(value ?? "").replace(/[^0-9a-f]/gi, "").slice(0, 6).toUpperCase();
  return cleaned ? `#${cleaned}` : "#";
}

function displayHexDraft(value) {
  return String(value ?? "").replace(/^#/, "");
}

function finalizeHexValue(value, fallback) {
  const cleaned = String(value ?? "").replace(/[^0-9a-f]/gi, "").slice(0, 6).toUpperCase();
  if (cleaned.length === 3) {
    return `#${cleaned.split("").map((char) => char + char).join("")}`;
  }
  if (cleaned.length === 6) {
    return `#${cleaned}`;
  }
  return fallback;
}

function normalizeAlphaDraft(value) {
  return String(value ?? "").replace(/[^\d]/g, "").slice(0, 3);
}

function finalizeAlphaValue(value, fallback = "100") {
  const numeric = Number(normalizeAlphaDraft(value));
  if (!Number.isFinite(numeric)) {
    return fallback;
  }
  return String(clamp(numeric, 0, 100));
}

function hexToRgb(hex) {
  const normalized = finalizeHexValue(hex, "#000000").slice(1);
  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  };
}

function hexToHsl(hex) {
  const { r, g, b } = hexToRgb(hex);
  const rNorm = r / 255;
  const gNorm = g / 255;
  const bNorm = b / 255;

  const max = Math.max(rNorm, gNorm, bNorm);
  const min = Math.min(rNorm, gNorm, bNorm);
  let h, s, l = (max + min) / 2;

  if (max === min) {
    h = s = 0;
  } else {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rNorm:
        h = (gNorm - bNorm) / d + (gNorm < bNorm ? 6 : 0);
        break;
      case gNorm:
        h = (bNorm - rNorm) / d + 2;
        break;
      case bNorm:
        h = (rNorm - gNorm) / d + 4;
        break;
    }
    h /= 6;
  }

  return {
    h: normalizeHue(Math.round(h * 360)),
    s: roundColorPercent(s),
    l: roundColorPercent(l),
  };
}

function hexToHsv(hex) {
  const { r, g, b } = hexToRgb(hex);
  const rNorm = r / 255;
  const gNorm = g / 255;
  const bNorm = b / 255;

  const max = Math.max(rNorm, gNorm, bNorm);
  const min = Math.min(rNorm, gNorm, bNorm);
  const d = max - min;
  let h;
  const s = max === 0 ? 0 : d / max;
  const v = max;

  if (max === min) {
    h = 0;
  } else {
    switch (max) {
      case rNorm:
        h = (gNorm - bNorm) / d + (gNorm < bNorm ? 6 : 0);
        break;
      case gNorm:
        h = (bNorm - rNorm) / d + 2;
        break;
      case bNorm:
        h = (rNorm - gNorm) / d + 4;
        break;
    }
    h /= 6;
  }

  return {
    h: normalizeHue(Math.round(h * 360)),
    s: roundColorPercent(s),
    v: roundColorPercent(v),
  };
}

function hsvToHex(h, s, v) {
  const hue = normalizeHue(h);
  const sNorm = s / 100;
  const vNorm = v / 100;
  const c = vNorm * sNorm;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = vNorm - c;
  let rNorm = 0;
  let gNorm = 0;
  let bNorm = 0;

  if (hue >= 0 && hue < 60) {
    rNorm = c; gNorm = x; bNorm = 0;
  } else if (hue >= 60 && hue < 120) {
    rNorm = x; gNorm = c; bNorm = 0;
  } else if (hue >= 120 && hue < 180) {
    rNorm = 0; gNorm = c; bNorm = x;
  } else if (hue >= 180 && hue < 240) {
    rNorm = 0; gNorm = x; bNorm = c;
  } else if (hue >= 240 && hue < 300) {
    rNorm = x; gNorm = 0; bNorm = c;
  } else if (hue >= 300 && hue < 360) {
    rNorm = c; gNorm = 0; bNorm = x;
  }

  const toHex = (n) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  return `#${toHex(rNorm)}${toHex(gNorm)}${toHex(bNorm)}`;
}

function hslToHex(h, s, l) {
  const hue = normalizeHue(h);
  const sNorm = s / 100;
  const lNorm = l / 100;

  const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lNorm - c / 2;
  let rNorm = 0;
  let gNorm = 0;
  let bNorm = 0;

  if (hue >= 0 && hue < 60) {
    rNorm = c; gNorm = x; bNorm = 0;
  } else if (hue >= 60 && hue < 120) {
    rNorm = x; gNorm = c; bNorm = 0;
  } else if (hue >= 120 && hue < 180) {
    rNorm = 0; gNorm = c; bNorm = x;
  } else if (hue >= 180 && hue < 240) {
    rNorm = 0; gNorm = x; bNorm = c;
  } else if (hue >= 240 && hue < 300) {
    rNorm = x; gNorm = 0; bNorm = c;
  } else if (hue >= 300 && hue < 360) {
    rNorm = c; gNorm = 0; bNorm = x;
  }

  const toHex = (n) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  return `#${toHex(rNorm)}${toHex(gNorm)}${toHex(bNorm)}`;
}

function composeColorValue(hex, alpha) {
  const normalizedHex = finalizeHexValue(hex, "#000000");
  const normalizedAlpha = Number(finalizeAlphaValue(alpha, "100"));
  if (normalizedAlpha >= 100) {
    return normalizedHex;
  }

  const { r, g, b } = hexToRgb(normalizedHex);
  const alphaValue = (normalizedAlpha / 100).toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  return `rgba(${r}, ${g}, ${b}, ${alphaValue})`;
}

function splitTopLevelComma(value) {
  const parts = [];
  let current = "";
  let depth = 0;

  for (const char of String(value ?? "")) {
    if (char === "(") {
      depth += 1;
      current += char;
      continue;
    }

    if (char === ")") {
      depth = Math.max(0, depth - 1);
      current += char;
      continue;
    }

    if (char === "," && depth === 0) {
      if (current.trim()) {
        parts.push(current.trim());
      }
      current = "";
      continue;
    }

    current += char;
  }

  if (current.trim()) {
    parts.push(current.trim());
  }

  return parts;
}

function normalizeFilterValue(value) {
  const normalized = String(value ?? "").trim();
  if (!normalized || normalized.toLowerCase() === "none") {
    return "";
  }
  return normalized;
}

function parseFilterFunctions(value) {
  return normalizeFilterValue(value).match(/[a-z-]+\([^)]*\)/gi) || [];
}

function extractBlurAmount(value) {
  const blurFunction = parseFilterFunctions(value).find((entry) => /^blur\(/i.test(entry));
  if (!blurFunction) {
    return null;
  }

  const match = blurFunction.match(/blur\((-?\d+(?:\.\d+)?)px\)/i);
  if (!match) {
    return null;
  }

  return Math.max(0, Math.round(Number(match[1]) || 0));
}

function createEffectLayer(type = "drop-shadow", overrides = {}) {
  const normalizedType = EFFECTS_LAYER_TYPES.includes(type) ? type : "drop-shadow";
  const defaults = normalizedType === "background-blur" || normalizedType === "layer-blur"
    ? { blur: 4 }
    : {
        hex: "#000000",
        alpha: 25,
        x: 0,
        y: normalizedType === "inner-shadow" ? 2 : 4,
        blur: 4,
        spread: 0,
      };

  return {
    id: overrides.id || `effects-layer-${Math.random().toString(36).slice(2, 10)}`,
    type: normalizedType,
    visible: overrides.visible !== false,
    hex: finalizeHexValue(overrides.hex, defaults.hex || "#000000"),
    alpha: Number(finalizeAlphaValue(overrides.alpha, String(defaults.alpha ?? 100))),
    x: Math.round(Number(overrides.x ?? defaults.x ?? 0) || 0),
    y: Math.round(Number(overrides.y ?? defaults.y ?? 0) || 0),
    blur: Math.max(0, Math.round(Number(overrides.blur ?? defaults.blur ?? 0) || 0)),
    spread: Math.round(Number(overrides.spread ?? defaults.spread ?? 0) || 0),
  };
}

function normalizeSerializedEffectsLayers(layers) {
  if (!Array.isArray(layers)) {
    return [];
  }

  return layers
    .map((layer) => createEffectLayer(layer?.type, layer))
    .filter((layer) => EFFECTS_LAYER_TYPES.includes(layer.type));
}

function parseStoredEffectsLayers(layersData) {
  const raw = String(layersData ?? "").trim();
  if (!raw) {
    return null;
  }

  try {
    return normalizeSerializedEffectsLayers(JSON.parse(raw));
  } catch {
    return null;
  }
}

function parseShadowEffectsFromBoxShadow(boxShadow) {
  const layers = splitTopLevelComma(boxShadow);
  if (!layers.length) {
    return [];
  }

  const parsed = [];
  for (const layer of layers) {
    const normalizedLayer = String(layer ?? "").trim();
    const colorLastMatch = normalizedLayer.match(/^(inset\s+)?(-?\d+(?:\.\d+)?)px\s+(-?\d+(?:\.\d+)?)px\s+(\d+(?:\.\d+)?)px(?:\s+(-?\d+(?:\.\d+)?)px)?\s+(.+)$/i);
    const colorFirstMatch = normalizedLayer.match(/^(inset\s+)?(.+?)\s+(-?\d+(?:\.\d+)?)px\s+(-?\d+(?:\.\d+)?)px\s+(\d+(?:\.\d+)?)px(?:\s+(-?\d+(?:\.\d+)?)px)?$/i);
    const match = colorLastMatch || colorFirstMatch;
    if (!match) {
      return [];
    }

    const isColorFirst = match === colorFirstMatch;
    const colorValue = isColorFirst ? match[2] : match[6];
    const xValue = isColorFirst ? match[3] : match[2];
    const yValue = isColorFirst ? match[4] : match[3];
    const blurValue = isColorFirst ? match[5] : match[4];
    const spreadValue = isColorFirst ? match[6] : match[5];
    const { hex, alpha } = toColorState(colorValue);
    parsed.push(createEffectLayer(match[1] ? "inner-shadow" : "drop-shadow", {
      hex,
      alpha: Number(alpha),
      x: Math.round(Number(xValue) || 0),
      y: Math.round(Number(yValue) || 0),
      blur: Math.max(0, Math.round(Number(blurValue) || 0)),
      spread: Math.round(Number(spreadValue ?? 0) || 0),
    }));
  }

  return parsed;
}

function initSerializedEffectsLayersFromSnapshot(effects) {
  const storedLayers = parseStoredEffectsLayers(effects?.layersData || effects?.[EFFECTS_LAYERS_VAR]);
  if (storedLayers) {
    return storedLayers;
  }

  const layers = [];
  const shadowLayers = parseShadowEffectsFromBoxShadow(effects?.boxShadow);
  if (shadowLayers.length) {
    layers.push(...shadowLayers);
  }

  const layerBlur = extractBlurAmount(effects?.filter);
  if (layerBlur != null) {
    layers.push(createEffectLayer("layer-blur", { blur: layerBlur }));
  }

  const backgroundBlur = extractBlurAmount(effects?.backdropFilter || effects?.webkitBackdropFilter);
  if (backgroundBlur != null) {
    layers.push(createEffectLayer("background-blur", { blur: backgroundBlur }));
  }

  return layers;
}

function serializeEffectsLayers(layers) {
  return normalizeSerializedEffectsLayers(layers).map((layer) => (
    EFFECTS_BLUR_TYPES.has(layer.type)
      ? {
          type: layer.type,
          visible: layer.visible,
          blur: layer.blur,
        }
      : {
          type: layer.type,
          visible: layer.visible,
          hex: layer.hex,
          alpha: layer.alpha,
          x: layer.x,
          y: layer.y,
          blur: layer.blur,
          spread: layer.spread,
        }
  ));
}

function effectsLayersSignature(layers) {
  return JSON.stringify(serializeEffectsLayers(layers));
}

function reorderEffectsLayers(layers, fromIndex, dropIndex) {
  return reorderFillLayers(layers, fromIndex, dropIndex);
}

function nextEffectTypeLayer(currentLayer, nextType) {
  if (currentLayer.type === nextType) {
    return currentLayer;
  }

  const currentIsBlur = EFFECTS_BLUR_TYPES.has(currentLayer.type);
  const nextIsBlur = EFFECTS_BLUR_TYPES.has(nextType);
  if (currentIsBlur === nextIsBlur) {
    return createEffectLayer(nextType, {
      ...currentLayer,
      type: nextType,
    });
  }

  return createEffectLayer(nextType, { visible: currentLayer.visible });
}

function effectLayerRowPopupId(layerId) {
  return `effects-popup-${layerId}`;
}

function effectLayerShadowCss(layer) {
  return `${layer.type === "inner-shadow" ? "inset " : ""}${layer.x}px ${layer.y}px ${layer.blur}px ${layer.spread}px ${composeColorValue(layer.hex, String(layer.alpha))}`;
}

function buildEffectsDeclarations(effects) {
  const layers = initSerializedEffectsLayersFromSnapshot(effects).filter((layer) => layer.visible);
  const declarations = [];
  const shadowLayers = layers.filter((layer) => EFFECTS_SHADOW_TYPES.has(layer.type));
  const layerBlur = layers
    .filter((layer) => layer.type === "layer-blur")
    .reduce((max, layer) => Math.max(max, layer.blur), 0);
  const backgroundBlur = layers
    .filter((layer) => layer.type === "background-blur")
    .reduce((max, layer) => Math.max(max, layer.blur), 0);

  if (shadowLayers.length) {
    declarations.push(createCssDeclaration("box-shadow", shadowLayers.map(effectLayerShadowCss).join(", ")));
  }
  if (layerBlur > 0) {
    declarations.push(createCssDeclaration("filter", `blur(${layerBlur}px)`));
  }
  if (backgroundBlur > 0) {
    declarations.push(createCssDeclaration("backdrop-filter", `blur(${backgroundBlur}px)`));
    declarations.push(createCssDeclaration("-webkit-backdrop-filter", `blur(${backgroundBlur}px)`));
  }

  return declarations;
}

function parseGeneratedFillBackground(background) {
  const layers = splitTopLevelComma(background);
  if (!layers.length) {
    return null;
  }

  const parsedLayers = [];
  for (const layer of layers) {
    const match = layer.match(/^linear-gradient\((.*)\)$/i);
    if (!match) {
      return null;
    }

    const stops = splitTopLevelComma(match[1]);
    if (stops.length !== 2 || stops[0] !== stops[1]) {
      return null;
    }

    const { hex, alpha } = toColorState(stops[0]);
    parsedLayers.push(createFillLayer(hex, alpha, true));
  }

  return parsedLayers;
}

const GENERIC_FONT_FAMILIES = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
  "emoji",
  "math",
  "fangsong",
]);

function normalizeDecimalInput(value) {
  return String(value ?? "").replace(/,/g, ".");
}

function normalizeFontWeight(value) {
  const normalized = String(value ?? "").trim().toLowerCase();
  const namedWeights = new Map([
    ["thin", "100"],
    ["extra light", "200"],
    ["light", "300"],
    ["regular", "400"],
    ["normal", "400"],
    ["medium", "500"],
    ["semibold", "600"],
    ["semi bold", "600"],
    ["bold", "700"],
    ["extra bold", "800"],
    ["black", "900"],
  ]);

  if (namedWeights.has(normalized)) {
    return namedWeights.get(normalized);
  }

  const match = normalizeDecimalInput(value).trim().match(/^\d+(\.\d+)?$/);
  if (!match) {
    return String(value ?? "").trim();
  }

  const rounded = Math.round(Number(match[0]) / 100) * 100;
  return String(clamp(rounded, 100, 900));
}

function parseFontFamilies(value) {
  return String(value ?? "")
    .split(",")
    .map((family) => family.trim().replace(/^['"]|['"]$/g, ""))
    .filter(Boolean);
}

function shouldShowTypography(fontFamilyValue) {
  const families = parseFontFamilies(fontFamilyValue);
  if (!families.length) {
    return false;
  }

  return families.some((family) => !GENERIC_FONT_FAMILIES.has(family.toLowerCase()));
}

function createCssDeclaration(property, value) {
  const normalizedValue = String(value ?? "").trim();
  if (!property || !normalizedValue) {
    return null;
  }

  return {
    property,
    value: normalizedValue,
    text: `${property}: ${normalizedValue};`,
  };
}

function createCssSection(title, declarations) {
  const cssDeclarations = declarations.filter(Boolean);
  if (!cssDeclarations.length) {
    return null;
  }

  const displayTitle = formatTitleLabel(title);
  return {
    title: displayTitle,
    declarations: cssDeclarations,
  };
}

function stripCssLength(value) {
  const normalized = String(value ?? "").trim();
  const match = normalized.match(/^-?\d+(\.\d+)?/);
  return match ? match[0] : normalized;
}

function formatDpLength(value) {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (normalized === "auto") {
    return "wrap_content";
  }
  if (normalized === "0" || normalized === "0px") {
    return "0dp";
  }
  return `${stripCssLength(value)}dp`;
}

function formatSpLength(value) {
  return `${stripCssLength(value)}sp`;
}

function cssColorToSwiftColor(value) {
  const { hex, alpha } = toColorState(value);
  const { r, g, b } = hexToRgb(hex);
  const channel = (number) => (number / 255).toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
  const opacity = (Number(alpha) / 100).toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  return `Color(red: ${channel(r)}, green: ${channel(g)}, blue: ${channel(b)}, opacity: ${opacity})`;
}

function cssColorToUiColor(value) {
  const { hex, alpha } = toColorState(value);
  const { r, g, b } = hexToRgb(hex);
  const channel = (number) => (number / 255).toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
  const opacity = (Number(alpha) / 100).toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  return `UIColor(red: ${channel(r)}, green: ${channel(g)}, blue: ${channel(b)}, alpha: ${opacity})`;
}

function cssColorToAndroidColor(value) {
  const { hex, alpha } = toColorState(value);
  const normalizedHex = finalizeHexValue(hex, "#000000").slice(1);
  const alphaNumber = Number(alpha);
  if (alphaNumber >= 100) {
    return `#${normalizedHex}`;
  }
  const alphaHex = Math.round(clamp(alphaNumber, 0, 100) * 2.55)
    .toString(16)
    .padStart(2, "0")
    .toUpperCase();
  return `#${alphaHex}${normalizedHex}`;
}

function firstFontFamily(value) {
  return parseFontFamilies(value)[0] || String(value ?? "").trim();
}

function swiftFontWeight(value) {
  const weight = Number(normalizeFontWeight(value));
  if (weight >= 800) return "heavy";
  if (weight >= 700) return "bold";
  if (weight >= 600) return "semibold";
  if (weight >= 500) return "medium";
  if (weight <= 300) return "light";
  return "regular";
}

function swiftTextAlignment(value) {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (normalized.includes("center")) return "center";
  if (normalized.includes("right") || normalized === "end") return "trailing";
  return "leading";
}

function androidTextAlignment(value) {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (normalized.includes("center")) return "center";
  if (normalized.includes("right") || normalized === "end") return "viewEnd";
  return "viewStart";
}

function formatCodeComment(format, text) {
  if (format === "android-xml") {
    return `<!-- ${text} -->`;
  }
  return `// ${text}`;
}

function formatUnsupportedDeclaration(format, declaration) {
  return formatCodeComment(format, `${declaration.property}: ${declaration.value}`);
}

function formatSwiftUIDeclaration(declaration) {
  const { property, value } = declaration;
  switch (property) {
    case "background-color":
      return `.background(${cssColorToSwiftColor(value)})`;
    case "font-family":
      return `.font(.custom("${firstFontFamily(value)}", size: 14))`;
    case "font-size":
      return `.font(.system(size: ${stripCssLength(value)}))`;
    case "font-weight":
      return `.fontWeight(.${swiftFontWeight(value)})`;
    case "line-height":
      return `.lineSpacing(${stripCssLength(value)})`;
    case "letter-spacing":
      return `.kerning(${stripCssLength(value)})`;
    case "text-align":
      return `.multilineTextAlignment(.${swiftTextAlignment(value)})`;
    case "border-color":
      return `.border(${cssColorToSwiftColor(value)})`;
    case "border-top-width":
    case "border-right-width":
    case "border-bottom-width":
    case "border-left-width":
      return `.border(.primary, width: ${stripCssLength(value)})`;
    case "opacity":
      return `.opacity(${value})`;
    case "box-shadow":
      return formatCodeComment("ios-swiftui", `shadow: ${value}`);
    case "width":
      return `.frame(width: ${stripCssLength(value)})`;
    case "height":
      return `.frame(height: ${stripCssLength(value)})`;
    case "padding-top":
      return `.padding(.top, ${stripCssLength(value)})`;
    case "padding-right":
      return `.padding(.trailing, ${stripCssLength(value)})`;
    case "padding-bottom":
      return `.padding(.bottom, ${stripCssLength(value)})`;
    case "padding-left":
      return `.padding(.leading, ${stripCssLength(value)})`;
    case "gap":
      return formatCodeComment("ios-swiftui", `spacing: ${value}`);
    case "border-radius":
      return `.cornerRadius(${stripCssLength(value)})`;
    default:
      return formatUnsupportedDeclaration("ios-swiftui", declaration);
  }
}

function formatUIKitDeclaration(declaration) {
  const { property, value } = declaration;
  switch (property) {
    case "background-color":
      return `view.backgroundColor = ${cssColorToUiColor(value)}`;
    case "font-family":
      return `label.font = UIFont(name: "${firstFontFamily(value)}", size: label.font.pointSize)`;
    case "font-size":
      return `label.font = UIFont.systemFont(ofSize: ${stripCssLength(value)})`;
    case "font-weight":
      return `label.font = UIFont.systemFont(ofSize: label.font.pointSize, weight: .${swiftFontWeight(value)})`;
    case "text-align":
      return `label.textAlignment = .${String(value).trim().toLowerCase().includes("center") ? "center" : String(value).trim().toLowerCase().includes("right") ? "right" : "left"}`;
    case "border-color":
      return `view.layer.borderColor = ${cssColorToUiColor(value)}.cgColor`;
    case "border-top-width":
    case "border-right-width":
    case "border-bottom-width":
    case "border-left-width":
      return `view.layer.borderWidth = ${stripCssLength(value)}`;
    case "opacity":
      return `view.alpha = ${value}`;
    case "box-shadow":
      return formatCodeComment("ios-uikit", `shadow: ${value}`);
    case "width":
      return `view.widthAnchor.constraint(equalToConstant: ${stripCssLength(value)}).isActive = true`;
    case "height":
      return `view.heightAnchor.constraint(equalToConstant: ${stripCssLength(value)}).isActive = true`;
    case "border-radius":
      return `view.layer.cornerRadius = ${stripCssLength(value)}`;
    default:
      return formatUnsupportedDeclaration("ios-uikit", declaration);
  }
}

function formatAndroidXmlDeclaration(declaration) {
  const { property, value } = declaration;
  switch (property) {
    case "background-color":
      return `android:background="${cssColorToAndroidColor(value)}"`;
    case "font-family":
      return `android:fontFamily="${firstFontFamily(value)}"`;
    case "font-size":
      return `android:textSize="${formatSpLength(value)}"`;
    case "font-weight":
      return `android:textStyle="${Number(normalizeFontWeight(value)) >= 600 ? "bold" : "normal"}"`;
    case "line-height":
      return `android:lineHeight="${formatDpLength(value)}"`;
    case "letter-spacing":
      return `android:letterSpacing="${stripCssLength(value)}"`;
    case "text-align":
      return `android:textAlignment="${androidTextAlignment(value)}"`;
    case "width":
      return `android:layout_width="${formatDpLength(value)}"`;
    case "height":
      return `android:layout_height="${formatDpLength(value)}"`;
    case "padding-top":
      return `android:paddingTop="${formatDpLength(value)}"`;
    case "padding-right":
      return `android:paddingEnd="${formatDpLength(value)}"`;
    case "padding-bottom":
      return `android:paddingBottom="${formatDpLength(value)}"`;
    case "padding-left":
      return `android:paddingStart="${formatDpLength(value)}"`;
    case "margin-top":
      return `android:layout_marginTop="${formatDpLength(value)}"`;
    case "margin-right":
      return `android:layout_marginEnd="${formatDpLength(value)}"`;
    case "margin-bottom":
      return `android:layout_marginBottom="${formatDpLength(value)}"`;
    case "margin-left":
      return `android:layout_marginStart="${formatDpLength(value)}"`;
    case "opacity":
      return `android:alpha="${value}"`;
    default:
      return formatUnsupportedDeclaration("android-xml", declaration);
  }
}

function formatDeclarationsForCode(declarations, format) {
  if (format === "ios-swiftui") {
    return declarations.map(formatSwiftUIDeclaration);
  }
  if (format === "ios-uikit") {
    return declarations.map(formatUIKitDeclaration);
  }
  if (format === "android-xml") {
    return declarations.map(formatAndroidXmlDeclaration);
  }
  return declarations.map((declaration) => declaration.text);
}

function formatCodeSections(sections, format) {
  return sections.map((section) => ({
    ...section,
    code: formatDeclarationsForCode(section.declarations, format).join("\n"),
  }));
}

function mapFieldDeclarations(fields = []) {
  return fields.map((field) => createCssDeclaration(field.property, field.value));
}

function parseGeneratedFillCssValues(background) {
  const layers = splitTopLevelComma(background);
  if (!layers.length) {
    return null;
  }

  const values = [];
  for (const layer of layers) {
    const match = layer.match(/^linear-gradient\((.*)\)$/i);
    if (!match) {
      return null;
    }

    const stops = splitTopLevelComma(match[1]);
    if (stops.length !== 2 || stops[0] !== stops[1]) {
      return null;
    }

    const { hex, alpha } = toColorState(stops[0]);
    values.push(composeColorValue(hex, alpha));
  }

  return values;
}

function buildFillDeclarations(fill) {
  const generatedFillValues = parseGeneratedFillCssValues(fill?.background);
  if (generatedFillValues?.length) {
    return generatedFillValues.map((value) => createCssDeclaration("background-color", value));
  }

  return [createCssDeclaration("background-color", fill?.backgroundColor)];
}

function parseStrokeSize(value, fallback = 0) {
  const match = String(value ?? "").trim().match(/^-?\d+/);
  if (!match) {
    return fallback;
  }
  return Math.max(0, Number.parseInt(match[0], 10));
}

function parseStrokeShadowWidth(value, fallback = 0) {
  const numeric = Number(value);
  if (Number.isFinite(numeric)) {
    return Math.max(0, numeric);
  }

  const match = String(value ?? "").trim().match(/^-?\d+(?:\.\d+)?/);
  if (!match) {
    return fallback;
  }
  return Math.max(0, Number.parseFloat(match[0]));
}

function buildSingleSideStrokeShadows(side, width, color, position) {
  const normalizedWidth = parseStrokeShadowWidth(width, 0);
  if (normalizedWidth <= 0) {
    return [];
  }

  const half = normalizedWidth / 2;
  if (position === "center") {
    return [
      ...buildSingleSideStrokeShadows(side, half, color, "inside"),
      ...buildSingleSideStrokeShadows(side, half, color, "outside"),
    ];
  }

  const insetPrefix = position === "inside" ? "inset " : "";
  if (side === "top") {
    return [position === "inside"
      ? `${insetPrefix}0 ${normalizedWidth}px 0 0 ${color}`
      : `0 -${normalizedWidth}px 0 0 ${color}`];
  }
  if (side === "bottom") {
    return [position === "inside"
      ? `${insetPrefix}0 -${normalizedWidth}px 0 0 ${color}`
      : `0 ${normalizedWidth}px 0 0 ${color}`];
  }
  if (side === "left") {
    return [position === "inside"
      ? `${insetPrefix}${normalizedWidth}px 0 0 0 ${color}`
      : `-${normalizedWidth}px 0 0 0 ${color}`];
  }
  return [position === "inside"
    ? `${insetPrefix}-${normalizedWidth}px 0 0 0 ${color}`
    : `${normalizedWidth}px 0 0 0 ${color}`];
}

function normalizeStrokeSerializedLayers(layers) {
  if (!Array.isArray(layers)) {
    return [];
  }

  return layers.map((layer) => ({
    value: String(layer?.value ?? "").trim() || "#000000",
    visible: layer?.visible !== false,
    position: ["center", "inside", "outside"].includes(layer?.position) ? layer.position : "center",
    sidesMode: STROKE_SIDES_OPTIONS.includes(layer?.sidesMode) ? layer.sidesMode : "all",
    width: parseStrokeSize(layer?.width, 1),
    customWidths: {
      top: parseStrokeSize(layer?.customWidths?.top, 0),
      right: parseStrokeSize(layer?.customWidths?.right, 0),
      bottom: parseStrokeSize(layer?.customWidths?.bottom, 0),
      left: parseStrokeSize(layer?.customWidths?.left, 0),
    },
  }));
}

function parseStoredStrokeLayers(layersData) {
  const raw = String(layersData ?? "").trim();
  if (!raw) {
    return null;
  }

  try {
    return normalizeStrokeSerializedLayers(JSON.parse(raw));
  } catch {
    return null;
  }
}

function parseStrokeShadowLayers(boxShadow) {
  const layers = splitTopLevelComma(boxShadow);
  if (!layers.length) {
    return [];
  }

  const parsed = [];
  let insideSpread = 0;
  let outsideSpread = 0;

  for (const layer of layers) {
    const match = layer.match(/^(inset\s+)?0(?:px)?\s+0(?:px)?\s+0(?:px)?\s+(-?\d+(?:\.\d+)?)px\s+(.+)$/i);
    if (!match) {
      return [];
    }

    const position = match[1] ? "inside" : "outside";
    const spread = Math.max(0, Math.round(Number(match[2]) || 0));
    const previousSpread = position === "inside" ? insideSpread : outsideSpread;
    const width = spread - previousSpread;
    if (width <= 0) {
      return [];
    }

    if (position === "inside") {
      insideSpread = spread;
    } else {
      outsideSpread = spread;
    }

    parsed.push({
      value: match[3].trim(),
      visible: true,
      position,
      sidesMode: "all",
      width,
      customWidths: { top: 0, right: 0, bottom: 0, left: 0 },
    });
  }

  return parsed;
}

function parseStrokeBorderLayers(stroke) {
  const sides = STROKE_SIDE_KEYS.map((side) => ({
    side,
    width: parseStrokeSize(stroke?.[`border${side.charAt(0).toUpperCase()}${side.slice(1)}Width`], 0),
    color: String(stroke?.[`border${side.charAt(0).toUpperCase()}${side.slice(1)}Color`] ?? "").trim(),
    style: String(stroke?.[`border${side.charAt(0).toUpperCase()}${side.slice(1)}Style`] ?? "").trim().toLowerCase(),
  }));
  const activeSides = sides.filter((side) => side.width > 0 && side.style !== "none" && !isTransparentColor(side.color));
  if (!activeSides.length) {
    return [];
  }

  if (activeSides.length === 4) {
    const first = activeSides[0];
    const allSame = activeSides.every((side) => side.width === first.width && side.color === first.color);
    if (allSame) {
      return [{
        value: first.color,
        visible: true,
        position: "center",
        sidesMode: "all",
        width: first.width,
        customWidths: { top: 0, right: 0, bottom: 0, left: 0 },
      }];
    }
  }

  if (activeSides.length === 1) {
    const only = activeSides[0];
    return [{
      value: only.color,
      visible: true,
      position: "center",
      sidesMode: only.side,
      width: only.width,
      customWidths: { top: 0, right: 0, bottom: 0, left: 0 },
    }];
  }

  const color = activeSides[0].color;
  return [{
    value: color,
    visible: true,
    position: "center",
    sidesMode: "custom",
    width: 1,
    customWidths: {
      top: sides.find((side) => side.side === "top")?.width ?? 0,
      right: sides.find((side) => side.side === "right")?.width ?? 0,
      bottom: sides.find((side) => side.side === "bottom")?.width ?? 0,
      left: sides.find((side) => side.side === "left")?.width ?? 0,
    },
  }];
}

function initSerializedStrokeLayersFromSnapshot(stroke) {
  const storedLayers = parseStoredStrokeLayers(stroke?.layersData || stroke?.[STROKE_LAYERS_VAR]);
  if (storedLayers) {
    return storedLayers;
  }

  const borderLayers = parseStrokeBorderLayers(stroke);
  const shadowLayers = parseStrokeShadowLayers(stroke?.boxShadow);
  return [...borderLayers, ...shadowLayers];
}

function buildStrokeStyleState(layers) {
  const shadowParts = [];
  let insideSpread = 0;
  let outsideSpread = 0;

  for (const layer of normalizeStrokeSerializedLayers(layers).filter((entry) => entry.visible)) {
    if (layer.sidesMode === "all") {
      if (layer.position === "center") {
        if (layer.width > 0) {
          insideSpread += layer.width / 2;
          outsideSpread += layer.width / 2;
          shadowParts.push(`inset 0 0 0 ${insideSpread}px ${layer.value}`);
          shadowParts.push(`0 0 0 ${outsideSpread}px ${layer.value}`);
        }
        continue;
      }

      if (layer.position === "inside") {
        if (layer.width > 0) {
          insideSpread += layer.width;
          shadowParts.push(`inset 0 0 0 ${insideSpread}px ${layer.value}`);
        }
        continue;
      }

      if (layer.position === "outside") {
        if (layer.width > 0) {
          outsideSpread += layer.width;
          shadowParts.push(`0 0 0 ${outsideSpread}px ${layer.value}`);
        }
        continue;
      }
      continue;
    }

    if (layer.sidesMode === "custom") {
      for (const side of STROKE_SIDE_KEYS) {
        const width = parseStrokeSize(layer.customWidths?.[side], 0);
        if (width > 0) {
          shadowParts.push(...buildSingleSideStrokeShadows(side, width, layer.value, layer.position));
        }
      }
      continue;
    }

    if (layer.width > 0) {
      shadowParts.push(...buildSingleSideStrokeShadows(layer.sidesMode, layer.width, layer.value, layer.position));
    }
  }

  const declarations = [];
  if (shadowParts.length) {
    declarations.push(createCssDeclaration("box-shadow", shadowParts.join(", ")));
  }

  return declarations;
}

function buildStrokeDeclarations(stroke) {
  const layers = initSerializedStrokeLayersFromSnapshot(stroke);
  if (layers.length) {
    return buildStrokeStyleState(layers);
  }

  return [
    createCssDeclaration("border-style", stroke?.borderStyle),
    createCssDeclaration("border-color", stroke?.borderColor),
  ];
}

function buildLayoutDeclarations(layout, { showFlexControls, showAlignedControls }) {
  return [
    createCssDeclaration("display", layout?.display),
    showFlexControls ? createCssDeclaration("flex-direction", layout?.flexDirection) : null,
    showAlignedControls ? createCssDeclaration("justify-content", layout?.justifyContent) : null,
    showAlignedControls ? createCssDeclaration("align-items", layout?.alignItems) : null,
    showAlignedControls ? createCssDeclaration("gap", layout?.gap) : null,
    showFlexControls ? createCssDeclaration("flex-wrap", layout?.flexWrap) : null,
  ];
}

function buildCodeSections(snapshot, visibility) {
  if (!snapshot) {
    return [];
  }

  return [
    createCssSection("Position", [
      createCssDeclaration("left", snapshot.position?.left),
      createCssDeclaration("top", snapshot.position?.top),
    ]),
    createCssSection("Size", mapFieldDeclarations(snapshot.size)),
    createCssSection("Layout", buildLayoutDeclarations(snapshot.layout, visibility)),
    visibility.showTypography ? createCssSection("Typography", [
      createCssDeclaration("font-family", snapshot.typography?.fontFamily),
      createCssDeclaration("font-weight", snapshot.typography?.fontWeight),
      createCssDeclaration("font-size", snapshot.typography?.fontSize),
      createCssDeclaration("line-height", snapshot.typography?.lineHeight),
      createCssDeclaration("letter-spacing", snapshot.typography?.letterSpacing),
      createCssDeclaration("text-align", snapshot.typography?.textAlign),
      createCssDeclaration("vertical-align", snapshot.typography?.verticalAlign),
    ]) : null,
    createCssSection("Radius", [
      createCssDeclaration("border-radius", snapshot.shape?.borderRadius),
    ]),
    createCssSection("Fill", buildFillDeclarations(snapshot.fill)),
    createCssSection("Stroke", buildStrokeDeclarations(snapshot.stroke)),
    createCssSection("Effects", buildEffectsDeclarations(snapshot.effects)),
  ].filter(Boolean);
}

function Section({ title, children }) {
  return (
    <section className="floating-inspector-section">
      <header>{formatTitleLabel(title)}</header>
      {children}
    </section>
  );
}

function CodeSection({ section, onCopySuccess }) {
  const [copied, setCopied] = useState(false);
  const lines = useMemo(() => section.code.split("\n"), [section.code]);

  const copySection = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(section.code);
      setCopied(true);
      onCopySuccess?.();
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      // Keep copy failures silent to match the existing toolbar copy behavior.
    }
  }, [onCopySuccess, section.code]);

  return (
    <section className="floating-inspector-section floating-inspector-code-section">
      <header>
        <span>{section.title}</span>
        <button
          type="button"
          className={`floating-inspector-code-copy${copied ? " is-copied" : ""}`}
          onClick={copySection}
          aria-label={copied ? "Copied section code" : "Copy section code"}
          title={copied ? "Copied" : "Copy"}
        >
          <CodeCopyAnimatedIcon copied={copied} />
        </button>
      </header>
      <div className="floating-inspector-code-block" aria-label={`${section.title} code`}>
        <div className="floating-inspector-code-line-numbers" aria-hidden="true">
          {lines.map((_line, index) => (
            <span className="floating-inspector-code-line-number" key={`${section.title}-line-number-${index}`}>{index + 1}</span>
          ))}
        </div>
        <span className="floating-inspector-code-divider" aria-hidden="true" />
        <div className="floating-inspector-code-lines">
          {lines.map((line, index) => (
            <code className="floating-inspector-code-line" key={`${section.title}-line-${index}`}>{line}</code>
          ))}
        </div>
      </div>
    </section>
  );
}

function CodeTab({ sections, onCopySuccess }) {
  return (
    <div className="floating-inspector-code-tab">
      {sections.length ? sections.map((section) => (
        <CodeSection key={section.title} section={section} onCopySuccess={onCopySuccess} />
      )) : (
        <div className="floating-inspector-code-empty">No CSS properties available.</div>
      )}
    </div>
  );
}

function CodeCopyAnimatedIcon({ copied }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <g
        className={`floating-inspector-icon-state ${copied ? "is-hidden-scaled" : "is-visible-scaled"}`}
      >
        <path
          d="M11.4443 9.80762C11.8293 9.80762 12.1489 9.80696 12.4082 9.82812C12.6732 9.84979 12.92 9.89729 13.1523 10.0156C13.5105 10.1982 13.8018 10.4895 13.9844 10.8477C14.1028 11.0801 14.1492 11.3267 14.1709 11.5918C14.1921 11.851 14.1924 12.1698 14.1924 12.5547V14.8291C14.1924 15.2141 14.1921 15.5337 14.1709 15.793C14.1492 16.058 14.1028 16.3047 13.9844 16.5371C13.8018 16.8953 13.5106 17.1866 13.1523 17.3691C12.92 17.4875 12.6732 17.534 12.4082 17.5557C12.1489 17.5768 11.8293 17.5771 11.4443 17.5771H9.16992C8.7851 17.5771 8.46621 17.5768 8.20703 17.5557C7.94199 17.534 7.69528 17.4875 7.46289 17.3691C7.10472 17.1866 6.81344 16.8953 6.63086 16.5371C6.51251 16.3048 6.46502 16.058 6.44336 15.793C6.42218 15.5337 6.42285 15.2141 6.42285 14.8291V12.5547C6.42285 12.1698 6.42219 11.851 6.44336 11.5918C6.46503 11.3267 6.51243 11.0801 6.63086 10.8477C6.81343 10.4894 7.10464 10.1982 7.46289 10.0156C7.6953 9.89721 7.94197 9.8498 8.20703 9.82812C8.4662 9.80696 8.78512 9.80762 9.16992 9.80762H11.4443ZM9.16992 10.8076C8.76863 10.8076 8.49713 10.8081 8.28809 10.8252C8.08529 10.8418 7.98493 10.8717 7.91699 10.9062C7.74684 10.993 7.60819 11.1316 7.52148 11.3018C7.4869 11.3697 7.45703 11.47 7.44043 11.6729C7.42335 11.8819 7.42285 12.1533 7.42285 12.5547V14.8291C7.42285 15.2304 7.42338 15.5019 7.44043 15.7109C7.45703 15.9141 7.48687 16.015 7.52148 16.083C7.60818 16.2531 7.7469 16.3918 7.91699 16.4785C7.98493 16.5131 8.08541 16.543 8.28809 16.5596C8.49713 16.5767 8.76864 16.5771 9.16992 16.5771H11.4443C11.8455 16.5771 12.1171 16.5766 12.3262 16.5596C12.5293 16.543 12.6302 16.5131 12.6982 16.4785C12.8685 16.3918 13.007 16.2532 13.0938 16.083C13.1284 16.015 13.1582 15.9142 13.1748 15.7109C13.1919 15.5019 13.1924 15.2304 13.1924 14.8291V12.5547C13.1924 12.1533 13.1919 11.8819 13.1748 11.6729C13.1582 11.4701 13.1283 11.3697 13.0938 11.3018C13.007 11.1316 12.8684 10.993 12.6982 10.9062C12.6302 10.8717 12.5293 10.8418 12.3262 10.8252C12.1171 10.8082 11.8455 10.8076 11.4443 10.8076H9.16992ZM14.8291 6.42285C15.2141 6.42285 15.5337 6.42218 15.793 6.44336C16.058 6.46503 16.3048 6.5125 16.5371 6.63086C16.8953 6.81343 17.1866 7.10473 17.3691 7.46289C17.4875 7.69527 17.534 7.942 17.5557 8.20703C17.5768 8.46621 17.5771 8.78511 17.5771 9.16992V11.5771C17.5771 11.901 17.5766 12.1694 17.5615 12.3887C17.5461 12.6125 17.5134 12.8224 17.4287 13.0244C17.2356 13.4844 16.8692 13.8508 16.4092 14.0439C16.2071 14.1287 15.9973 14.1613 15.7734 14.1768C15.5542 14.1919 15.2858 14.1924 14.9619 14.1924V13.1924C15.2998 13.1924 15.5282 13.1919 15.7051 13.1797C15.8773 13.1678 15.9639 13.1457 16.0225 13.1211C16.2407 13.0294 16.4142 12.856 16.5059 12.6377C16.5304 12.5791 16.5526 12.4924 16.5645 12.3203C16.5767 12.1434 16.5771 11.9149 16.5771 11.5771V9.16992C16.5771 8.76865 16.5766 8.49713 16.5596 8.28809C16.543 8.08543 16.5131 7.98492 16.4785 7.91699C16.3918 7.74691 16.2531 7.60818 16.083 7.52148C16.015 7.48687 15.9141 7.45703 15.7109 7.44043C15.5019 7.42338 15.2304 7.42285 14.8291 7.42285H12.4229C12.0849 7.42285 11.8566 7.42333 11.6797 7.43555C11.5076 7.44743 11.4209 7.46861 11.3623 7.49316C11.1439 7.58485 10.9697 7.75914 10.8779 7.97754C10.8534 8.03612 10.8322 8.1229 10.8203 8.29492C10.8081 8.47183 10.8076 8.7002 10.8076 9.03809H9.80762C9.80762 8.71398 9.80712 8.44492 9.82227 8.22559C9.83775 8.00183 9.87126 7.79185 9.95605 7.58984C10.1492 7.13022 10.515 6.76435 10.9746 6.57129C11.1767 6.48648 11.3865 6.45298 11.6104 6.4375C11.8297 6.42235 12.0987 6.42285 12.4229 6.42285H14.8291Z"
          fill="currentColor"
        />
      </g>
      <g
        className={`floating-inspector-icon-state ${copied ? "is-visible-scaled" : "is-hidden-scaled"}`}
      >
        <path
          d="M12 4.5C16.1421 4.5 19.5 7.85786 19.5 12C19.5 16.1421 16.1421 19.5 12 19.5C7.85786 19.5 4.5 16.1421 4.5 12C4.5 7.85786 7.85786 4.5 12 4.5ZM12 5.5C8.41015 5.5 5.5 8.41015 5.5 12C5.5 15.5899 8.41015 18.5 12 18.5C15.5899 18.5 18.5 15.5899 18.5 12C18.5 8.41015 15.5899 5.5 12 5.5ZM14.334 8.72266C14.4872 8.49289 14.7976 8.43081 15.0273 8.58398C15.2571 8.73716 15.3192 9.04758 15.166 9.27734L11.166 15.2773C11.0733 15.4164 10.9172 15.5 10.75 15.5C10.5828 15.5 10.4267 15.4164 10.334 15.2773L8.33398 12.2773C8.18081 12.0476 8.24289 11.7372 8.47266 11.584C8.70242 11.4308 9.01284 11.4929 9.16602 11.7227L10.75 14.0986L14.334 8.72266Z"
          fill="currentColor"
        />
      </g>
    </svg>
  );
}

function TextField({
  label,
  value,
  onCommit,
  hideLabel = false,
  hidePx = false,
  numeric = false,
  step = 1,
  precision = null,
  allowDecimal = true,
  allowNegative = true,
  normalizeValue = null,
  placeholder = "",
  startAdornment = null,
}) {
  const [draft, setDraft] = useState(() => (hidePx ? stripPxSuffix(value) : (value || "")));
  const [isFocused, setIsFocused] = useState(false);

  const shouldSelectAllOnFocus = useMemo(() => {
    const candidate = String(draft || value || "").trim().toLowerCase();
    return /^-?\d+(\.\d+)?(px|%|rem|em|vh|vw)?$/.test(candidate);
  }, [draft, value]);

  useEffect(() => {
    if (!isFocused) {
      setDraft(hidePx ? stripPxSuffix(value) : (value || ""));
    }
  }, [hidePx, isFocused, value]);

  const commit = () => {
    const nextValue = normalizeValue ? normalizeValue(draft) : draft;
    setDraft(nextValue);
    onCommit(nextValue);
  };

  const onKeyDown = (event) => {
    const input = event.currentTarget;
    const key = event.key === "," ? "." : event.key;
    const isDecimalKey = key === ".";
    const isMinusKey = key === "-";

    if (
      numeric &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      (/^\d$/.test(key) || (allowDecimal && isDecimalKey) || (allowNegative && isMinusKey))
    ) {
      event.preventDefault();
      const nextValue = insertAtSelection(draft, input, key);
      const cursor = getSelectionStart(input, draft.length) + key.length;
      setDraft(nextValue);
      queueMicrotask(() => {
        input.setSelectionRange(cursor, cursor);
      });
      return;
    }

    if (event.key === "Enter") {
      commit();
      event.currentTarget.blur();
      return;
    }

    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") {
      return;
    }

    const match = String(draft || value || "").trim().match(/^-?\d+(\.\d+)?/);
    if (!match) {
      return;
    }

    event.preventDefault();
    const delta = event.shiftKey ? step * 10 : step;
    const sign = event.key === "ArrowUp" ? 1 : -1;
    const nextValue = formatNumber(Number(match[0]) + sign * delta, precision);
    setDraft(nextValue);
    onCommit(nextValue);
  };

  return (
    <label className="floating-inspector-field">
      {hideLabel ? null : <span>{formatTitleLabel(label)}</span>}
      {startAdornment ? (
        <div className="floating-inspector-text-input-shell">
          <span className="floating-inspector-text-input-adornment" aria-hidden="true">
            {startAdornment}
          </span>
          <input
            type="text"
            value={draft}
            placeholder={placeholder}
            inputMode={numeric ? "decimal" : "text"}
            onFocus={(event) => {
              setIsFocused(true);
              if (shouldSelectAllOnFocus) {
                event.currentTarget.select();
              }
            }}
            onInput={(event) => setDraft(event.currentTarget.value)}
            onBlur={() => {
              setIsFocused(false);
              commit();
            }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              event.stopPropagation();
              onKeyDown(event);
            }}
          />
        </div>
      ) : (
        <input
          type="text"
          value={draft}
          placeholder={placeholder}
          inputMode={numeric ? "decimal" : "text"}
          onFocus={(event) => {
            setIsFocused(true);
            if (shouldSelectAllOnFocus) {
              event.currentTarget.select();
            }
          }}
          onInput={(event) => setDraft(event.currentTarget.value)}
          onBlur={() => {
            setIsFocused(false);
            commit();
          }}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            event.stopPropagation();
            onKeyDown(event);
          }}
        />
      )}
    </label>
  );
}

function SelectField({ label, value, options, onChange, hideLabel = false }) {
  const normalizedOptions = useMemo(() => {
    const baseOptions = (options || []).map((option) => (
      typeof option === "string" ? { label: option, value: option } : option
    ));

    if (!value || baseOptions.some((option) => option.value === value)) {
      return baseOptions;
    }

    return [{ label: value, value }, ...baseOptions];
  }, [options, value]);

  return (
    <label className="floating-inspector-field">
      {hideLabel ? null : <span>{formatTitleLabel(label)}</span>}
      <div className="floating-inspector-select-shell">
        <select
          value={value || ""}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          onChange={(event) => onChange(event.currentTarget.value)}
        >
          {!value ? <option value="">auto</option> : null}
          {normalizedOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <span className="floating-inspector-select-icon" aria-hidden="true">
          <svg viewBox="0 0 14 14">
            <path
              d="M8.64645 5.64645C8.84171 5.45118 9.15822 5.45118 9.35348 5.64645C9.54874 5.84171 9.54874 6.15822 9.35348 6.35348L7.35348 8.35348C7.15822 8.54874 6.84171 8.54874 6.64645 8.35348L4.64645 6.35348C4.45118 6.15822 4.45118 5.84171 4.64645 5.64645C4.84171 5.45118 5.15822 5.45118 5.35348 5.64645L6.99996 7.29293L8.64645 5.64645Z"
              fill="currentColor"
            />
          </svg>
        </span>
      </div>
    </label>
  );
}

function PickerNumberInput({ value, max, onChange }) {
  const [draft, setDraft] = useState(() => String(roundDisplayNumber(value)));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(String(roundDisplayNumber(value)));
  }, [value, focused]);

  const commit = (raw) => {
    const num = clamp(parseInt(raw, 10) || 0, 0, max);
    setDraft(String(num));
    onChange(num);
  };

  return (
    <input
      type="text"
      value={draft}
      onFocus={() => setFocused(true)}
      onInput={(e) => setDraft(e.currentTarget.value)}
      onBlur={() => {
        setFocused(false);
        commit(draft);
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") commit(draft);
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

function ColorPickerPopup({ initialHex, initialAlpha, anchorRect, anchorElement, onCommit, onClose, animationState }) {
  const popupRef = useRef(null);
  const canvasRef = useRef(null);
  const hslCanvasElem = useRef(null);
  const hueRef = useRef(null);
  const alphaRef = useRef(null);
  
  const [hsv, setHsv] = useState(() => ({ ...hexToHsv(initialHex), a: Number(initialAlpha) }));
  const [mode, setMode] = useState("HSL"); // HSL, RGB, HSB, HEX
  const [isDragging, setIsDragging] = useState(null); // 'canvas' | 'hue' | 'alpha' — for canvas repaint coarseness only
  const isDraggingRef = useRef(null); // synchronous drag tracking, not subject to React render delay

  const hueColor = useMemo(() => hsvToHex(hsv.h, 100, 100), [hsv.h]);
  const currentColor = useMemo(() => hsvToHex(hsv.h, hsv.s, hsv.v), [hsv.h, hsv.s, hsv.v]);
  const [hexDraft, setHexDraft] = useState(() => displayHexDraft(currentColor));

  // Sync h/s/v from parent only when initialHex changes and no drag is active.
  useEffect(() => {
    if (isDraggingRef.current) return;
    const nextHsv = hexToHsv(initialHex);
    setHsv(prev => ({ ...prev, ...preserveHueIfNeeded(prev, nextHsv) }));
  }, [initialHex]);

  // Sync alpha separately so an alpha-only change never re-derives h/s/v (bug 3).
  useEffect(() => {
    const nextA = Number(initialAlpha);
    setHsv(prev => (prev.a === nextA ? prev : { ...prev, a: nextA }));
  }, [initialAlpha]);

  useEffect(() => {
    if (mode === "HEX") {
      setHexDraft(displayHexDraft(currentColor));
    }
  }, [currentColor, mode]);

  const canvasBackground = useMemo(() => {
    return { backgroundColor: hueColor };
  }, [hueColor]);

  const thumbPosition = useMemo(() => {
    if (mode === "HSL") {
      const hsl = hexToHsl(currentColor);
      return { left: `${hsl.s}%`, top: `${100 - hsl.l}%` };
    }
    return { left: `${hsv.s}%`, top: `${100 - hsv.v}%` };
  }, [mode, hsv, currentColor]);

  // Paint HSL canvas row-by-row using Canvas 2D API.
  // Each row: hsl(H, 0%, L%) on left → hsl(H, 100%, L%) on right.
  // L=100% at top (all white), L=50% at middle (pure hue on right), L=0% at bottom (all black).
  // During drag: coarse pass (incr=4) for speed; after drag: full-detail repaint.
  useEffect(() => {
    if (mode !== "HSL") return;
    const canvas = hslCanvasElem.current;
    if (!canvas) return;

    // Defer until after layout so offsetWidth/offsetHeight are accurate.
    const rafId = requestAnimationFrame(() => {
      const w = canvas.offsetWidth || canvas.parentElement?.offsetWidth || 216;
      const h = canvas.offsetHeight || w;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      const incr = isDragging === "canvas" ? 4 : 1;

      for (let yi = 0; yi < h; yi += incr) {
        const l = (1 - yi / h) * 100;
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, `hsl(${hsv.h}, 0%, ${l}%)`);
        grad.addColorStop(1, `hsl(${hsv.h}, 100%, ${l}%)`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, yi, w, incr);
      }
    });

    return () => cancelAnimationFrame(rafId);
  }, [mode, hsv.h, isDragging]);

  useEffect(() => {
    const isInsidePicker = (event) => {
      const path = typeof event.composedPath === "function" ? event.composedPath() : [];
      return (
        (popupRef.current && (popupRef.current.contains(event.target) || path.includes(popupRef.current))) ||
        (anchorElement && (anchorElement.contains(event.target) || path.includes(anchorElement)))
      );
    };

    const handlePointerDownOutside = (event) => {
      if (isInsidePicker(event)) {
        return;
      }
      blockInteractionEvent(event);
      blockNextDocumentClick();
      onClose();
    };

    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };

    document.addEventListener("pointerdown", handlePointerDownOutside, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDownOutside, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose, anchorElement]);

  const popupStyle = useMemo(() => {
    if (!anchorRect) return { display: "none" };
    const spaceBelow = window.innerHeight - anchorRect.bottom;
    const popupHeight = 310;
    const top = spaceBelow > popupHeight + 20 
      ? anchorRect.bottom + 4 
      : Math.max(12, anchorRect.top - popupHeight - 4);
    return {
      top: `${top}px`,
      left: `${anchorRect.left}px`,
    };
  }, [anchorRect]);

  const handleEyedropper = async () => {
    if (!window.EyeDropper) return;
    try {
      const dropper = new window.EyeDropper();
      const result = await dropper.open();
      const { hex, alpha } = toColorState(result.sRGBHex);
      const nextHsv = { ...hexToHsv(hex), a: Number(alpha) };
      setHsv(prev => ({ ...prev, ...preserveHueIfNeeded(prev, nextHsv) }));
      onCommit(hex, alpha);
    } catch (e) {}
  };

  const updatePart = (key, value) => {
    setHsv(prev => {
      const nextHsv = { ...prev, [key]: value };
      onCommit(hsvToHex(nextHsv.h, nextHsv.s, nextHsv.v), String(nextHsv.a));
      return nextHsv;
    });
  };

  const renderInputs = () => {
    if (mode === "HEX") {
      return (
        <div className="floating-inspector-picker-input-group">
          <div className="floating-inspector-picker-input-cell">
            <input
              type="text"
              value={hexDraft}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") {
                  const hex = finalizeHexValue(hexDraft, currentColor);
                  const nextHsv = hexToHsv(hex);
                  setHexDraft(displayHexDraft(hex));
                  setHsv(prev => ({ ...prev, ...preserveHueIfNeeded(prev, nextHsv) }));
                  onCommit(hex, String(hsv.a));
                  e.currentTarget.blur();
                }
              }}
              onInput={(e) => {
                const hexStr = e.currentTarget.value.replace(/[^0-9a-f]/gi, "").slice(0, 6);
                setHexDraft(hexStr.toUpperCase());
                if (hexStr.length === 6 || hexStr.length === 3) {
                  const hex = finalizeHexValue(hexStr, currentColor);
                  const nextHsv = hexToHsv(hex);
                  setHsv(prev => ({ ...prev, ...preserveHueIfNeeded(prev, nextHsv) }));
                  onCommit(hex, String(hsv.a));
                }
              }}
              onBlur={() => {
                const hex = finalizeHexValue(hexDraft, currentColor);
                const nextHsv = hexToHsv(hex);
                setHexDraft(displayHexDraft(hex));
                setHsv(prev => ({ ...prev, ...preserveHueIfNeeded(prev, nextHsv) }));
                onCommit(hex, String(hsv.a));
              }}
            />
          </div>
          <div className="floating-inspector-picker-input-cell" data-unit="%">
            <PickerNumberInput value={hsv.a} max={100} onChange={(num) => updatePart("a", num)} />
          </div>
        </div>
      );
    }

    if (mode === "RGB") {
      const { r, g, b } = hexToRgb(currentColor);
      const commitRgb = (parts) => {
        const nextRgb = { r, g, b, ...parts };
        const hex = `#${nextRgb.r.toString(16).padStart(2, "0")}${nextRgb.g.toString(16).padStart(2, "0")}${nextRgb.b.toString(16).padStart(2, "0")}`;
        const nextHsv = hexToHsv(hex);
        setHsv(prev => ({ ...prev, ...preserveHueIfNeeded(prev, nextHsv) }));
        onCommit(hex, String(hsv.a));
      };
      return (
        <div className="floating-inspector-picker-input-group">
          {[["r", r, 255], ["g", g, 255], ["b", b, 255]].map(([k, v, max]) => (
            <div className="floating-inspector-picker-input-cell" key={k}>
              <PickerNumberInput value={v} max={max} onChange={(num) => commitRgb({ [k]: num })} />
            </div>
          ))}
          <div className="floating-inspector-picker-input-cell" data-unit="%">
            <PickerNumberInput value={hsv.a} max={100} onChange={(num) => updatePart("a", num)} />
          </div>
        </div>
      );
    }

    if (mode === "HSB") {
      return (
        <div className="floating-inspector-picker-input-group">
          {[["h", hsv.h, 359], ["s", hsv.s, 100], ["v", hsv.v, 100]].map(([k, v, max]) => (
            <div className="floating-inspector-picker-input-cell" key={k}>
              <PickerNumberInput value={roundDisplayNumber(v)} max={max} onChange={(num) => updatePart(k, num)} />
            </div>
          ))}
          <div className="floating-inspector-picker-input-cell" data-unit="%">
            <PickerNumberInput value={hsv.a} max={100} onChange={(num) => updatePart("a", num)} />
          </div>
        </div>
      );
    }

    const parsedHsl = hexToHsl(currentColor);
    const hsl = hasUndefinedHslHue(parsedHsl) ? { ...parsedHsl, h: hsv.h } : parsedHsl;
    return (
      <div className="floating-inspector-picker-input-group">
        {[["h", hsl.h, 359], ["s", hsl.s, 100], ["l", hsl.l, 100]].map(([k, v, max]) => (
          <div className="floating-inspector-picker-input-cell" key={k}>
            <PickerNumberInput
              value={roundDisplayNumber(v)}
              max={max}
              onChange={(num) => {
                const nextHsl = { ...hsl, [k]: num };
                const hex = hslToHex(nextHsl.h, nextHsl.s, nextHsl.l);
                const nextHsv = hexToHsv(hex);
                setHsv(prev => ({ ...prev, ...preserveHueIfNeeded(prev, nextHsv), h: nextHsl.h }));
                onCommit(hex, String(hsv.a));
              }}
            />
          </div>
        ))}
        <div className="floating-inspector-picker-input-cell" data-unit="%">
          <PickerNumberInput value={hsv.a} max={100} onChange={(num) => updatePart("a", num)} />
        </div>
      </div>
    );
  };

  const modeRef = useRef(mode);
  useEffect(() => { modeRef.current = mode; }, [mode]);

  const onCommitRef = useRef(onCommit);
  useEffect(() => { onCommitRef.current = onCommit; }, [onCommit]);

  const handleTrackPointerDown = (type, ref) => (e) => {
    blockInteractionEvent(e);
    blockNextDocumentClick();

    const applyPointer = (clientX, clientY) => {
      const rect = ref.current?.getBoundingClientRect();
      if (!rect) return;
      const isSlider = type === "hue" || type === "alpha";
      const x = isSlider
        ? clamp((clientX - rect.left - 8) / (rect.width - 16), 0, 1)
        : clamp((clientX - rect.left) / rect.width, 0, 1);
      const y = clamp((clientY - rect.top) / rect.height, 0, 1);
      setHsv(prev => {
        let nextHsv = { ...prev };
        if (type === "canvas") {
          if (modeRef.current === "HSL") {
            const hslS = Math.round(x * 100);
            const hslL = Math.round((1 - y) * 100);
            const hex = hslToHex(nextHsv.h, hslS, hslL);
            const converted = hexToHsv(hex);
            nextHsv.s = converted.s;
            nextHsv.v = converted.v;
          } else {
            nextHsv.s = Math.round(x * 100);
            nextHsv.v = Math.round((1 - y) * 100);
          }
        } else if (type === "hue") {
          nextHsv.h = hueFromPointerRatio(x);
        } else if (type === "alpha") {
          nextHsv.a = Math.round(x * 100);
        }
        onCommitRef.current(hsvToHex(nextHsv.h, nextHsv.s, nextHsv.v), String(nextHsv.a));
        return nextHsv;
      });
    };

    isDraggingRef.current = type;
    setIsDragging(type);
    applyPointer(e.clientX, e.clientY);

    const onMove = (ev) => applyPointer(ev.clientX, ev.clientY);
    const onUp = (ev) => {
      blockInteractionEvent(ev);
      blockNextDocumentClick();
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      isDraggingRef.current = null;
      setIsDragging(null);
    };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
  };

  return (
    <div 
      ref={popupRef} 
      className={`floating-inspector-color-picker floating-inspector-popup-anim is-${animationState}`} 
      style={popupStyle}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div 
        ref={canvasRef}
        className="floating-inspector-picker-canvas"
        onPointerDown={handleTrackPointerDown("canvas", canvasRef)}
      >
        {mode === "HSL" ? (
          <canvas
            ref={hslCanvasElem}
            className="floating-inspector-picker-hsl-canvas"
          />
        ) : (
          <div
            className="floating-inspector-picker-canvas-bg"
            style={canvasBackground}
          />
        )}
        <div 
          className="floating-inspector-picker-thumb" 
          style={{ 
            ...thumbPosition,
            backgroundColor: currentColor
          }} 
        />
      </div>

      <div className="floating-inspector-picker-sliders">
        <button 
          className="floating-inspector-picker-eyedropper" 
          disabled={typeof window !== 'undefined' && !window.EyeDropper}
          onClick={handleEyedropper}
          title="Pick color from screen"
        >
          <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M18.0308 5.49349C19.007 6.46982 19.0071 8.05277 18.0308 9.02903L16.8908 10.1691C17.9196 11.9344 15.9103 13.8671 14.206 12.8539L9.78035 17.2795C9.55166 17.5081 9.25514 17.6571 8.93513 17.7035L8.35716 17.7871C8.25053 17.8025 8.15164 17.8518 8.07542 17.9279L7.76261 18.2408C7.34846 18.6549 6.8019 18.9106 6.21857 18.963L6.18957 18.9658C5.25661 19.0495 4.47614 18.2668 4.56198 17.3341L4.56474 17.3065C4.6183 16.7251 4.87288 16.1808 5.28566 15.7679L5.59916 15.4544C5.67569 15.3778 5.72558 15.2779 5.74072 15.1706L5.82152 14.594C5.86691 14.2718 6.01616 13.9728 6.24619 13.7426L10.6704 9.31836C9.65673 7.61393 11.5897 5.60438 13.3552 6.63357L14.4953 5.49349C15.4716 4.51718 17.0545 4.51718 18.0308 5.49349ZM6.9533 14.4497C6.87674 14.5264 6.82686 14.6262 6.81174 14.7335L6.73095 15.3101C6.68554 15.6323 6.53627 15.9314 6.30627 16.1616L5.99277 16.4751C5.74511 16.7227 5.59193 17.0495 5.5598 17.3983L5.55704 17.4259C5.52853 17.7367 5.78892 17.9979 6.0998 17.9701L6.1288 17.9673C6.47887 17.9359 6.80697 17.7822 7.0555 17.5336L7.36831 17.2208C7.59708 16.9921 7.89408 16.8439 8.21422 16.7975L8.7915 16.7133C8.89811 16.6978 8.99704 16.6486 9.07324 16.5724L13.4347 12.211L11.3133 10.0897L6.9533 14.4497ZM17.3237 6.2006C16.738 5.61481 15.7882 5.61481 15.2024 6.2006L14.0554 7.34758C13.7372 7.66582 13.2432 7.72897 12.8553 7.50088C11.9667 6.97851 10.9892 8.02756 11.573 8.87711L11.6738 9.0235C11.691 9.04856 11.7103 9.07243 11.7318 9.09394L14.4304 11.7925C14.4519 11.814 14.4758 11.8333 14.5008 11.8505L14.6472 11.9514C15.4967 12.5348 16.5455 11.5575 16.0235 10.669C15.7952 10.2811 15.8585 9.78719 16.1768 9.4689L17.3237 8.32192C17.9095 7.73619 17.9094 6.7864 17.3237 6.2006Z" fill="currentColor"/>
          </svg>
        </button>
        <div className="floating-inspector-picker-slider-group">
          <div 
            ref={hueRef}
            className="floating-inspector-picker-slider floating-inspector-picker-slider-hue"
            onPointerDown={handleTrackPointerDown("hue", hueRef)}
          >
            <div className="floating-inspector-picker-slider-thumb" style={{ left: `calc(${(hsv.h / 360) * 100}% + ${(8 - (hsv.h / 360) * 16).toFixed(3)}px)` }}>
              <span
                className="floating-inspector-picker-slider-thumb-color"
                style={{ background: hueColor }}
              />
            </div>
          </div>
          <div 
            ref={alphaRef}
            className="floating-inspector-picker-slider floating-inspector-picker-slider-alpha"
            onPointerDown={handleTrackPointerDown("alpha", alphaRef)}
          >
            <div 
              className="floating-inspector-picker-slider-alpha-gradient" 
              style={{ background: `linear-gradient(to right, transparent, ${currentColor})` }} 
            />
            <div className="floating-inspector-picker-slider-thumb" style={{ left: `calc(${hsv.a}% + ${(8 - hsv.a * 0.16).toFixed(3)}px)` }}>
              <span
                className="floating-inspector-picker-slider-thumb-color"
                style={{ background: composeColorValue(currentColor, String(hsv.a)) }}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="floating-inspector-picker-inputs">
        <button className="floating-inspector-picker-mode" onClick={() => {
          const modes = ["HSL", "RGB", "HSB", "HEX"];
          setMode(modes[(modes.indexOf(mode) + 1) % modes.length]);
        }}>
          {mode}
          <svg viewBox="0 0 14 14"><path d="M5 6l2 2 2-2" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>
        </button>
        {renderInputs()}
      </div>
    </div>
  );
}

function ColorInputCell({
  value,
  onCommit,
  pickerOpen: controlledPickerOpen,
  onPickerOpenChange,
  swatchAriaLabel = "Edit color",
  popupId,
}) {
  const swatchRef = useRef(null);
  const pickerIdRef = useRef(`color-picker-${Math.random().toString(36).slice(2)}`);
  const [draftHex, setDraftHex] = useState(() => toColorState(value).hex);
  const [draftAlpha, setDraftAlpha] = useState(() => toColorState(value).alpha);
  const [isFocused, setIsFocused] = useState(false);
  const [uncontrolledPickerOpen, setUncontrolledPickerOpen] = useState(false);
  const pickerOpen = controlledPickerOpen ?? uncontrolledPickerOpen;
  const { shouldRender: shouldRenderPicker, animationState: pickerAnimationState } = useAnimatedVisibility(pickerOpen);

  const setPickerOpen = (nextOpen) => {
    if (nextOpen) {
      announceSecondaryPopupOpen(popupId || pickerIdRef.current);
    }

    if (onPickerOpenChange) {
      onPickerOpenChange(nextOpen);
      return;
    }
    setUncontrolledPickerOpen(nextOpen);
  };

  useEffect(() => {
    const handlePeerPickerOpen = (event) => {
      if (event.detail?.popupId === (popupId || pickerIdRef.current)) {
        return;
      }

      if (onPickerOpenChange) {
        onPickerOpenChange(false);
        return;
      }

      setUncontrolledPickerOpen(false);
    };

    document.addEventListener(SECONDARY_POPUP_OPEN_EVENT, handlePeerPickerOpen);
    return () => {
      document.removeEventListener(SECONDARY_POPUP_OPEN_EVENT, handlePeerPickerOpen);
    };
  }, [onPickerOpenChange, popupId]);

  const commit = (nextHex = draftHex, nextAlpha = draftAlpha) => {
    const finalHex = finalizeHexValue(nextHex, toColorState(value).hex);
    const finalAlpha = finalizeAlphaValue(nextAlpha, toColorState(value).alpha);
    setDraftHex(finalHex);
    setDraftAlpha(finalAlpha);
    onCommit(finalHex, finalAlpha, composeColorValue(finalHex, finalAlpha));
  };

  useEffect(() => {
    if (!isFocused && !pickerOpen) {
      const nextState = toColorState(value);
      setDraftHex(nextState.hex);
      setDraftAlpha(nextState.alpha);
    }
  }, [isFocused, pickerOpen, value]);

  const togglePicker = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setPickerOpen(!pickerOpen);
  };

  const portalContainer = useMemo(() => {
    return getFloatingPortalContainer();
  }, [pickerOpen]); // Re-evaluate when picker opens to ensure container is ready

  return (
    <div className="floating-inspector-color-input">
      <button
        ref={swatchRef}
        type="button"
        className="floating-inspector-color-swatch-button"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={togglePicker}
        aria-label={swatchAriaLabel}
      >
        <span
          className="floating-inspector-color-swatch"
          style={{ background: composeColorValue(draftHex, draftAlpha) }}
        />
      </button>
      <input
        type="text"
        className="floating-inspector-color-hex-input"
        value={displayHexDraft(draftHex)}
        onFocus={() => setIsFocused(true)}
        onInput={(event) => setDraftHex(normalizeHexDraft(event.currentTarget.value))}
        onBlur={() => {
          setIsFocused(false);
          commit();
        }}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") {
            commit();
            event.currentTarget.blur();
          }
        }}
      />
      <span className="floating-inspector-alpha-divider" aria-hidden="true" />
      <input
        type="text"
        className="floating-inspector-alpha-input"
        value={draftAlpha}
        inputMode="numeric"
        onFocus={() => setIsFocused(true)}
        onInput={(event) => setDraftAlpha(normalizeAlphaDraft(event.currentTarget.value))}
        onBlur={() => {
          setIsFocused(false);
          commit();
        }}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") {
            commit();
            event.currentTarget.blur();
          }
        }}
      />
      {shouldRenderPicker && portalContainer && createPortal(
        <ColorPickerPopup 
          initialHex={draftHex} 
          initialAlpha={draftAlpha}
          anchorRect={swatchRef.current?.getBoundingClientRect()}
          anchorElement={swatchRef.current}
          animationState={pickerAnimationState}
          onCommit={(hex, alpha) => {
            const finalHex = finalizeHexValue(hex, draftHex);
            const finalAlpha = finalizeAlphaValue(alpha, draftAlpha);
            setDraftHex(finalHex);
            setDraftAlpha(finalAlpha);
            onCommit(finalHex, finalAlpha, composeColorValue(finalHex, finalAlpha));
          }}
          onClose={() => setPickerOpen(false)}
        />,
        portalContainer
      )}
    </div>
  );
}

function ColorField({ label, value, onCommit, hideLabel = false }) {
  return (
    <label className="floating-inspector-field">
      {hideLabel ? null : <span>{formatTitleLabel(label)}</span>}
      <div className="floating-inspector-color-row">
        <ColorInputCell
          value={value}
          swatchAriaLabel={`Edit ${formatTitleLabel(label)} color`}
          onCommit={(_hex, _alpha, colorValue) => onCommit(colorValue)}
        />
      </div>
    </label>
  );
}

let fillLayerIdCounter = 0;

function createFillLayer(hex = "#FFFFFF", alpha = "100", visible = true) {
  return {
    id: `fill-layer-${Date.now()}-${fillLayerIdCounter++}`,
    hex: finalizeHexValue(hex, "#FFFFFF"),
    alpha: Number(finalizeAlphaValue(alpha, "100")),
    visible,
  };
}

function isTransparentColor(value) {
  const normalized = String(value ?? "").trim().toLowerCase();
  return (
    !normalized ||
    normalized === "transparent" ||
    normalized === "rgba(0, 0, 0, 0)" ||
    normalized === "rgba(0,0,0,0)"
  );
}

function initFillLayersFromSnapshot(backgroundColor, background) {
  const generatedLayers = parseGeneratedFillBackground(background);
  if (generatedLayers) {
    return generatedLayers;
  }

  if (isTransparentColor(backgroundColor)) {
    return [];
  }

  const { hex, alpha } = toColorState(backgroundColor);
  return [createFillLayer(hex, alpha, true)];
}

function fillLayerToCssValue(layer) {
  return composeColorValue(layer.hex, String(layer.alpha));
}

function serializeFillLayers(layers) {
  return layers.map((layer) => ({
    value: fillLayerToCssValue(layer),
    visible: layer.visible,
  }));
}

function fillLayersSignature(layers) {
  return JSON.stringify(serializeFillLayers(layers));
}

function reorderFillLayers(layers, fromIndex, dropIndex) {
  if (fromIndex < 0 || dropIndex < 0 || fromIndex >= layers.length) {
    return layers;
  }

  const insertIndex = dropIndex > fromIndex ? dropIndex - 1 : dropIndex;
  if (insertIndex === fromIndex) {
    return layers;
  }

  const next = [...layers];
  const [layer] = next.splice(fromIndex, 1);
  next.splice(clamp(insertIndex, 0, next.length), 0, layer);
  return next;
}

function FillSection({ backgroundColor, background, selectedElement, onApplyFill }) {
  const listRef = useRef(null);
  const pendingFillSignatureRef = useRef(null);
  const [layers, setLayers] = useState(() => initFillLayersFromSnapshot(backgroundColor, background));
  const [pickerLayerId, setPickerLayerId] = useState(null);
  const [dragState, setDragState] = useState(null);

  useEffect(() => {
    setLayers(initFillLayersFromSnapshot(backgroundColor, background));
    pendingFillSignatureRef.current = null;
    setPickerLayerId(null);
    setDragState(null);
  }, [selectedElement]);

  useEffect(() => {
    if (pickerLayerId || dragState) {
      return;
    }

    const nextLayers = initFillLayersFromSnapshot(backgroundColor, background);
    const nextSignature = fillLayersSignature(nextLayers);
    if (pendingFillSignatureRef.current) {
      if (nextSignature === pendingFillSignatureRef.current) {
        pendingFillSignatureRef.current = null;
      }
      return;
    }

    if (nextSignature !== fillLayersSignature(layers)) {
      setLayers(nextLayers);
    }
  }, [background, backgroundColor, dragState, layers, pickerLayerId]);

  useEffect(() => {
    const handlePopupOpen = (event) => {
      const currentPopupId = pickerLayerId ? `fill-picker-${pickerLayerId}` : null;
      if (currentPopupId && event.detail?.popupId !== currentPopupId) {
        setPickerLayerId(null);
      }
    };

    document.addEventListener(SECONDARY_POPUP_OPEN_EVENT, handlePopupOpen);
    return () => {
      document.removeEventListener(SECONDARY_POPUP_OPEN_EVENT, handlePopupOpen);
    };
  }, [pickerLayerId]);

  const commitLayers = (updater) => {
    setLayers((current) => {
      const next = typeof updater === "function" ? updater(current) : updater;
      pendingFillSignatureRef.current = fillLayersSignature(next);
      onApplyFill(serializeFillLayers(next));
      return next;
    });
  };

  const addLayer = () => {
    commitLayers((current) => [...current, createFillLayer()]);
  };

  const updateLayer = (id, patch) => {
    commitLayers((current) => current.map((layer) => (
      layer.id === id ? { ...layer, ...patch } : layer
    )));
  };

  const removeLayer = (id) => {
    commitLayers((current) => current.filter((layer) => layer.id !== id));
  };

  const getDropTarget = (clientY) => {
    const list = listRef.current;
    const rows = Array.from(list?.querySelectorAll("[data-fill-layer-index]") || []);
    if (!rows.length) {
      return { dropIndex: 0, dropTop: 0 };
    }

    const listRect = list.getBoundingClientRect();
    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      const index = Number(row.getAttribute("data-fill-layer-index"));
      if (clientY < rect.top + rect.height / 2) {
        return { dropIndex: index, dropTop: rect.top - listRect.top };
      }
    }

    const lastRect = rows[rows.length - 1].getBoundingClientRect();
    return { dropIndex: rows.length, dropTop: lastRect.bottom - listRect.top };
  };

  useEffect(() => {
    if (!dragState) {
      return;
    }

    const onPointerMove = (event) => {
      const nextTarget = getDropTarget(event.clientY);
      setDragState((current) => current ? {
        ...current,
        ...nextTarget,
      } : current);
    };

    const finishDrag = () => {
      commitLayers(reorderFillLayers(dragState.originalLayers, dragState.index, dragState.dropIndex));
      setDragState(null);
    };

    const cancelDrag = (event) => {
      if (event.key !== "Escape") {
        return;
      }
      event.preventDefault();
      setLayers(dragState.originalLayers);
      setDragState(null);
    };

    window.addEventListener("pointermove", onPointerMove, true);
    window.addEventListener("pointerup", finishDrag, true);
    window.addEventListener("pointercancel", finishDrag, true);
    window.addEventListener("keydown", cancelDrag, true);

    return () => {
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("pointerup", finishDrag, true);
      window.removeEventListener("pointercancel", finishDrag, true);
      window.removeEventListener("keydown", cancelDrag, true);
    };
  }, [dragState]);

  const startLayerDrag = (event, index) => {
    event.preventDefault();
    event.stopPropagation();
    setPickerLayerId(null);
    const initialTarget = getDropTarget(event.clientY);
    setDragState({
      index,
      ...initialTarget,
      originalLayers: layers,
    });
  };

  return (
    <section className={`floating-inspector-section floating-inspector-fill-section${layers.length ? "" : " is-empty"}`}>
      <header className="floating-inspector-fill-header">
        <span>Fill</span>
        <div className="floating-inspector-fill-header-actions">
          <button type="button" className="floating-inspector-fill-add" onClick={addLayer} aria-label="Add fill layer">
            <AddIcon />
          </button>
        </div>
      </header>
      {layers.length ? (
        <div className="floating-inspector-fill-list" ref={listRef}>
          {layers.map((layer, index) => (
            <FillLayerRow
              key={layer.id}
              layer={layer}
              index={index}
              pickerOpen={pickerLayerId === layer.id}
              onStartDrag={(event) => startLayerDrag(event, index)}
              onPatch={(patch) => updateLayer(layer.id, patch)}
              onRemove={() => removeLayer(layer.id)}
              onToggleVisible={() => updateLayer(layer.id, { visible: !layer.visible })}
              onTogglePicker={() => setPickerLayerId((current) => current === layer.id ? null : layer.id)}
              onClosePicker={() => setPickerLayerId(null)}
            />
          ))}
          {dragState ? (
            <div
              className="floating-inspector-fill-drop-line"
              style={{ top: `${dragState.dropTop}px` }}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function FillLayerRow({
  layer,
  index,
  pickerOpen,
  onStartDrag,
  onPatch,
  onRemove,
  onToggleVisible,
  onTogglePicker,
  onClosePicker,
}) {
  return (
    <div
      className={`floating-inspector-fill-layer${layer.visible ? "" : " is-hidden"}`}
      data-fill-layer-index={index}
    >
      <button type="button" className="floating-inspector-fill-handle" onPointerDown={onStartDrag} aria-label="Reorder fill layer">
        <GripIcon />
      </button>
      <ColorInputCell
        value={composeColorValue(layer.hex, String(layer.alpha))}
        pickerOpen={pickerOpen}
        popupId={`fill-picker-${layer.id}`}
        swatchAriaLabel="Edit fill color"
        onPickerOpenChange={(nextOpen) => {
          if (nextOpen) {
            onTogglePicker();
            return;
          }
          onClosePicker();
        }}
        onCommit={(hex, alpha) => onPatch({ hex, alpha: Number(alpha) })}
      />
      <button type="button" className="floating-inspector-fill-eye" onClick={onToggleVisible} aria-label={layer.visible ? "Hide fill layer" : "Show fill layer"}>
        {layer.visible ? <EyeIcon /> : <CloseEyeIcon />}
      </button>
      <button type="button" className="floating-inspector-fill-remove" onClick={onRemove} aria-label="Remove fill layer">
        <MinusIcon />
      </button>
    </div>
  );
}

let strokeLayerIdCounter = 0;

function createStrokeLayer({
  value = "#000000",
  visible = true,
  position = "center",
  sidesMode = "all",
  width = 1,
  customWidths = null,
} = {}) {
  const { hex, alpha } = toColorState(value);
  return {
    id: `stroke-layer-${Date.now()}-${strokeLayerIdCounter++}`,
    hex,
    alpha: Number(alpha),
    visible,
    position: ["center", "inside", "outside"].includes(position) ? position : "center",
    sidesMode: STROKE_SIDES_OPTIONS.includes(sidesMode) ? sidesMode : "all",
    width: parseStrokeSize(width, 1),
    customWidths: {
      top: parseStrokeSize(customWidths?.top, 0),
      right: parseStrokeSize(customWidths?.right, 0),
      bottom: parseStrokeSize(customWidths?.bottom, 0),
      left: parseStrokeSize(customWidths?.left, 0),
    },
  };
}

function strokeLayerToSerialized(layer) {
  return {
    value: composeColorValue(layer.hex, String(layer.alpha)),
    visible: layer.visible,
    position: layer.position,
    sidesMode: layer.sidesMode,
    width: parseStrokeSize(layer.width, 1),
    customWidths: {
      top: parseStrokeSize(layer.customWidths?.top, 0),
      right: parseStrokeSize(layer.customWidths?.right, 0),
      bottom: parseStrokeSize(layer.customWidths?.bottom, 0),
      left: parseStrokeSize(layer.customWidths?.left, 0),
    },
  };
}

function serializeStrokeLayers(layers) {
  return layers.map(strokeLayerToSerialized);
}

function strokeLayersSignature(layers) {
  return JSON.stringify(serializeStrokeLayers(layers));
}

function initStrokeLayersFromSnapshot(stroke) {
  return initSerializedStrokeLayersFromSnapshot(stroke).map((layer) => createStrokeLayer(layer));
}

function StrokeNumberInput({ value, onCommit, disabled = false, className = "", title = "" }) {
  const [draft, setDraft] = useState(() => String(parseStrokeSize(value, 0)));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(parseStrokeSize(value, 0)));
    }
  }, [focused, value]);

  const commit = (rawValue) => {
    const nextValue = parseStrokeSize(rawValue, parseStrokeSize(value, 0));
    setDraft(String(nextValue));
    onCommit(nextValue);
  };

  return (
    <input
      type="text"
      className={className}
      value={draft}
      title={title}
      inputMode="numeric"
      disabled={disabled}
      onFocus={() => setFocused(true)}
      onInput={(event) => setDraft(String(event.currentTarget.value ?? "").replace(/[^\d]/g, "").slice(0, 4))}
      onBlur={() => {
        setFocused(false);
        commit(draft);
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter") {
          commit(draft);
          event.currentTarget.blur();
          return;
        }

        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") {
          return;
        }

        event.preventDefault();
        const delta = event.shiftKey ? 10 : 1;
        const sign = event.key === "ArrowUp" ? 1 : -1;
        const nextValue = Math.max(0, parseStrokeSize(draft, parseStrokeSize(value, 0)) + sign * delta);
        setDraft(String(nextValue));
        onCommit(nextValue);
      }}
    />
  );
}

function StrokeLayerRow({
  layer,
  index,
  pickerOpen,
  onStartDrag,
  onPatch,
  onRemove,
  onToggleVisible,
  onTogglePicker,
  onClosePicker,
}) {
  const colorValue = composeColorValue(layer.hex, String(layer.alpha));
  const isCustom = layer.sidesMode === "custom";
  const isSidesActive = layer.sidesMode !== "all";

  return (
    <div
      className={`floating-inspector-stroke-layer${layer.visible ? "" : " is-hidden"}${isCustom ? " is-custom" : ""}`}
      data-stroke-layer-index={index}
    >
      <button type="button" className="floating-inspector-stroke-handle" onPointerDown={onStartDrag} aria-label="Reorder stroke layer">
        <GripIcon />
      </button>

      <div className="floating-inspector-stroke-color-row">
        <ColorInputCell
          value={colorValue}
          pickerOpen={pickerOpen}
          popupId={`stroke-picker-${layer.id}`}
          swatchAriaLabel="Edit stroke color"
          onPickerOpenChange={(nextOpen) => {
            if (nextOpen) {
              onTogglePicker();
              return;
            }
            onClosePicker();
          }}
          onCommit={(hex, alpha) => onPatch({ hex, alpha: Number(alpha) })}
        />
        <button type="button" className="floating-inspector-stroke-eye" onClick={onToggleVisible} aria-label={layer.visible ? "Hide stroke layer" : "Show stroke layer"}>
          {layer.visible ? <EyeIcon /> : <CloseEyeIcon />}
        </button>
        <button type="button" className="floating-inspector-stroke-remove" onClick={onRemove} aria-label="Remove stroke layer">
          <MinusIcon />
        </button>
      </div>

      <div className="floating-inspector-stroke-controls">
        <div className="floating-inspector-stroke-main-controls">
          <div className="floating-inspector-stroke-position floating-inspector-select-shell">
            <select
              value={layer.position}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => event.stopPropagation()}
              onChange={(event) => onPatch({ position: event.currentTarget.value })}
            >
              {["center", "inside", "outside"].map((option) => (
                <option key={option} value={option}>{formatTitleLabel(option)}</option>
              ))}
            </select>
            <span className="floating-inspector-select-icon" aria-hidden="true">
              <ChevronIcon />
            </span>
          </div>

          <div className="floating-inspector-stroke-width">
            <span className="floating-inspector-stroke-width-icon" aria-hidden="true">
              <StrokeWidthIcon />
            </span>
            <StrokeNumberInput
              value={layer.width}
              disabled={isCustom}
              className="floating-inspector-stroke-width-input"
              title="Stroke width"
              onCommit={(nextWidth) => onPatch({ width: nextWidth })}
            />
          </div>
        </div>

        <div className="floating-inspector-stroke-sides-actions">
          <span className="floating-inspector-stroke-sides-placeholder" aria-hidden="true" />
          <div className="floating-inspector-stroke-sides-wrap">
            <button
              type="button"
              className={`floating-inspector-stroke-sides-btn${isSidesActive ? " is-active" : ""}`}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
              }}
              aria-label={`Stroke sides: ${layer.sidesMode}`}
            >
              <StrokeSidesIcon mode={layer.sidesMode} />
            </button>
            <select
              className="floating-inspector-stroke-sides-native"
              value={layer.sidesMode}
              aria-label="Stroke sides mode"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => event.stopPropagation()}
              onChange={(event) => onPatch({ sidesMode: event.currentTarget.value })}
            >
              {["all", "top", "bottom", "left", "right", "custom"].map((option) => (
                <option key={option} value={option}>
                  {formatTitleLabel(option)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className={`floating-inspector-stroke-custom${isCustom ? " is-open" : ""}`}>
        <div className="floating-inspector-stroke-custom-grid">
          {[
            { side: "left", icon: <StrokeDirectionIcon side="left" /> },
            { side: "top", icon: <StrokeDirectionIcon side="top" /> },
            { side: "right", icon: <StrokeDirectionIcon side="right" /> },
            { side: "bottom", icon: <StrokeDirectionIcon side="bottom" /> },
          ].map((item) => (
            <label key={item.side} className="floating-inspector-stroke-custom-field">
              <span className="floating-inspector-stroke-custom-icon" aria-hidden="true">{item.icon}</span>
              <StrokeNumberInput
                value={layer.customWidths[item.side]}
                className="floating-inspector-stroke-custom-input"
                title={`${formatTitleLabel(item.side)} stroke width`}
                onCommit={(nextWidth) => onPatch({
                  customWidths: {
                    ...layer.customWidths,
                    [item.side]: nextWidth,
                  },
                })}
              />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

function StrokeSection({ stroke, selectedElement, onApplyStroke }) {
  const listRef = useRef(null);
  const pendingStrokeSignatureRef = useRef(null);
  const [layers, setLayers] = useState(() => initStrokeLayersFromSnapshot(stroke));
  const [pickerLayerId, setPickerLayerId] = useState(null);
  const [dragState, setDragState] = useState(null);

  useEffect(() => {
    setLayers(initStrokeLayersFromSnapshot(stroke));
    pendingStrokeSignatureRef.current = null;
    setPickerLayerId(null);
    setDragState(null);
  }, [selectedElement]);

  useEffect(() => {
    if (pickerLayerId || dragState) {
      return;
    }

    const nextLayers = initStrokeLayersFromSnapshot(stroke);
    const nextSignature = strokeLayersSignature(nextLayers);
    if (pendingStrokeSignatureRef.current) {
      if (nextSignature === pendingStrokeSignatureRef.current) {
        pendingStrokeSignatureRef.current = null;
      }
      return;
    }

    if (nextSignature !== strokeLayersSignature(layers)) {
      setLayers(nextLayers);
    }
  }, [dragState, layers, pickerLayerId, stroke]);

  const commitLayers = (updater) => {
    setLayers((current) => {
      const next = typeof updater === "function" ? updater(current) : updater;
      pendingStrokeSignatureRef.current = strokeLayersSignature(next);
      onApplyStroke(serializeStrokeLayers(next));
      return next;
    });
  };

  const addLayer = () => {
    commitLayers((current) => [createStrokeLayer(), ...current]);
  };

  const updateLayer = (id, patch) => {
    commitLayers((current) => current.map((layer) => (
      layer.id === id ? { ...layer, ...patch } : layer
    )));
  };

  const removeLayer = (id) => {
    commitLayers((current) => current.filter((layer) => layer.id !== id));
  };

  const getDropTarget = (clientY) => {
    const list = listRef.current;
    const rows = Array.from(list?.querySelectorAll("[data-stroke-layer-index]") || []);
    if (!rows.length) {
      return { dropIndex: 0, dropTop: 0 };
    }

    const listRect = list.getBoundingClientRect();
    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      const index = Number(row.getAttribute("data-stroke-layer-index"));
      if (clientY < rect.top + rect.height / 2) {
        return { dropIndex: index, dropTop: rect.top - listRect.top };
      }
    }

    const lastRect = rows[rows.length - 1].getBoundingClientRect();
    return { dropIndex: rows.length, dropTop: lastRect.bottom - listRect.top };
  };

  useEffect(() => {
    if (!dragState) {
      return;
    }

    const onPointerMove = (event) => {
      const nextTarget = getDropTarget(event.clientY);
      setDragState((current) => current ? { ...current, ...nextTarget } : current);
    };

    const finishDrag = () => {
      commitLayers(reorderFillLayers(dragState.originalLayers, dragState.index, dragState.dropIndex));
      setDragState(null);
    };

    const cancelDrag = (event) => {
      if (event.key !== "Escape") {
        return;
      }
      event.preventDefault();
      setLayers(dragState.originalLayers);
      setDragState(null);
    };

    window.addEventListener("pointermove", onPointerMove, true);
    window.addEventListener("pointerup", finishDrag, true);
    window.addEventListener("pointercancel", finishDrag, true);
    window.addEventListener("keydown", cancelDrag, true);

    return () => {
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("pointerup", finishDrag, true);
      window.removeEventListener("pointercancel", finishDrag, true);
      window.removeEventListener("keydown", cancelDrag, true);
    };
  }, [dragState]);

  const startLayerDrag = (event, index) => {
    event.preventDefault();
    event.stopPropagation();
    setPickerLayerId(null);
    const initialTarget = getDropTarget(event.clientY);
    setDragState({
      index,
      ...initialTarget,
      originalLayers: layers,
    });
  };

  return (
    <section className={`floating-inspector-section floating-inspector-stroke-section${layers.length ? "" : " is-empty"}`}>
      <header className="floating-inspector-stroke-header">
        <span>Stroke</span>
        <div className="floating-inspector-stroke-header-actions">
          <button type="button" className="floating-inspector-stroke-add" onClick={addLayer} aria-label="Add stroke layer">
            <AddIcon />
          </button>
        </div>
      </header>
      {layers.length ? (
        <div className="floating-inspector-stroke-list" ref={listRef}>
          {layers.map((layer, index) => (
            <StrokeLayerRow
              key={layer.id}
              layer={layer}
              index={index}
              pickerOpen={pickerLayerId === layer.id}
              onStartDrag={(event) => startLayerDrag(event, index)}
              onPatch={(patch) => updateLayer(layer.id, patch)}
              onRemove={() => removeLayer(layer.id)}
              onToggleVisible={() => updateLayer(layer.id, { visible: !layer.visible })}
              onTogglePicker={() => setPickerLayerId((current) => current === layer.id ? null : layer.id)}
              onClosePicker={() => setPickerLayerId(null)}
            />
          ))}
          {dragState ? (
            <div className="floating-inspector-stroke-drop-line" style={{ top: `${dragState.dropTop}px` }} />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function EffectPopupNumberInput({
  value,
  allowNegative = false,
  min = allowNegative ? null : 0,
  onCommit,
}) {
  const [draft, setDraft] = useState(() => String(Math.round(Number(value) || 0)));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(Math.round(Number(value) || 0)));
    }
  }, [focused, value]);

  const commit = (rawValue) => {
    const match = String(rawValue ?? "").trim().match(/^-?\d+/);
    let nextValue = match ? Number.parseInt(match[0], 10) : Math.round(Number(value) || 0);
    if (!allowNegative) {
      nextValue = Math.max(0, nextValue);
    }
    if (min != null) {
      nextValue = Math.max(min, nextValue);
    }
    setDraft(String(nextValue));
    onCommit(nextValue);
  };

  return (
    <input
      type="text"
      className="floating-inspector-effects-popup-input"
      value={draft}
      inputMode="numeric"
      onFocus={(event) => {
        setFocused(true);
        event.currentTarget.select();
      }}
      onInput={(event) => {
        const sanitized = allowNegative
          ? String(event.currentTarget.value ?? "").replace(/[^\d-]/g, "").replace(/(?!^)-/g, "")
          : String(event.currentTarget.value ?? "").replace(/[^\d]/g, "");
        setDraft(sanitized.slice(0, 5));
      }}
      onBlur={() => {
        setFocused(false);
        commit(draft);
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        const input = event.currentTarget;
        const key = event.key;

        if (
          !event.metaKey &&
          !event.ctrlKey &&
          !event.altKey &&
          (/^\d$/.test(key) || (allowNegative && key === "-"))
        ) {
          event.preventDefault();
          const nextValue = insertAtSelection(draft, input, key);
          const sanitized = allowNegative
            ? nextValue.replace(/[^\d-]/g, "").replace(/(?!^)-/g, "")
            : nextValue.replace(/[^\d]/g, "");
          const cursor = getSelectionStart(input, draft.length) + key.length;
          setDraft(sanitized.slice(0, 5));
          queueMicrotask(() => {
            const nextCursor = Math.min(cursor, sanitized.slice(0, 5).length);
            input.setSelectionRange(nextCursor, nextCursor);
          });
          return;
        }

        if (key === "Backspace" && !event.metaKey && !event.ctrlKey) {
          event.preventDefault();
          const start = input.selectionStart ?? draft.length;
          const end = input.selectionEnd ?? draft.length;
          let nextValue;
          let cursor;
          if (start !== end) {
            nextValue = draft.slice(0, start) + draft.slice(end);
            cursor = start;
          } else if (start > 0) {
            nextValue = draft.slice(0, start - 1) + draft.slice(start);
            cursor = start - 1;
          } else {
            return;
          }
          setDraft(nextValue);
          queueMicrotask(() => input.setSelectionRange(cursor, cursor));
          return;
        }

        if (key === "Delete" && !event.metaKey && !event.ctrlKey) {
          event.preventDefault();
          const start = input.selectionStart ?? draft.length;
          const end = input.selectionEnd ?? draft.length;
          let nextValue;
          let cursor;
          if (start !== end) {
            nextValue = draft.slice(0, start) + draft.slice(end);
            cursor = start;
          } else if (end < draft.length) {
            nextValue = draft.slice(0, start) + draft.slice(end + 1);
            cursor = start;
          } else {
            return;
          }
          setDraft(nextValue);
          queueMicrotask(() => input.setSelectionRange(cursor, cursor));
          return;
        }

        if (event.key === "Enter") {
          commit(draft);
          event.currentTarget.blur();
          return;
        }

        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") {
          return;
        }

        event.preventDefault();
        const delta = event.shiftKey ? 10 : 1;
        const sign = event.key === "ArrowUp" ? 1 : -1;
        const currentValue = Number.parseInt(draft || value || 0, 10) || 0;
        commit(String(currentValue + sign * delta));
      }}
    />
  );
}

function EffectsPopupColorRow({ layer, popupId, onPatch }) {
  return (
    <div className="floating-inspector-effects-popup-color-row">
      <span className="floating-inspector-effects-popup-color-spacer" aria-hidden="true" />
      <ColorInputCell
        value={composeColorValue(layer.hex, String(layer.alpha))}
        popupId={popupId}
        swatchAriaLabel="Edit effect color"
        onCommit={(hex, alpha) => onPatch({ hex, alpha: Number(alpha) })}
      />
    </div>
  );
}

function EffectsTypeSelect({ layer, className = "", onChangeType }) {
  return (
    <div
      className={`floating-inspector-effects-type floating-inspector-select-shell${className ? ` ${className}` : ""}`}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <select
        value={layer.type}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
        onChange={(event) => onChangeType(event.currentTarget.value)}
      >
        <option value="background-blur">Background blur</option>
        <option value="layer-blur">Layer blur</option>
        <option value="drop-shadow">Drop shadow</option>
        <option value="inner-shadow">Inner shadow</option>
      </select>
      <span className="floating-inspector-select-icon floating-inspector-effects-type-icon" aria-hidden="true">
        <ChevronIcon />
      </span>
    </div>
  );
}

function EffectsParameterPopup({ layer, rowRect, panelRect, onPatch, onClose, animationState }) {
  const popupRef = useRef(null);
  const dragRef = useRef(null);
  const [manualPosition, setManualPosition] = useState(null);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    const handlePointerDownOutside = (event) => {
      const path = typeof event.composedPath === "function" ? event.composedPath() : [];
      if (popupRef.current && (popupRef.current.contains(event.target) || path.includes(popupRef.current))) {
        return;
      }
      if (isEventInsideColorPicker(event)) {
        return;
      }
      blockInteractionEvent(event);
      blockNextDocumentClick();
      onClose();
    };

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };

    document.addEventListener("pointerdown", handlePointerDownOutside, true);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDownOutside, true);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [onClose]);

  useEffect(() => {
    setManualPosition(null);
    dragRef.current = null;
    setIsDragging(false);
  }, [layer.id]);

  const popupStyle = useMemo(() => {
    if (!rowRect || !panelRect) {
      return { display: "none" };
    }

    const width = 260;
    const shadowHeight = 212;
    const blurHeight = 116;
    const estimatedHeight = EFFECTS_SHADOW_TYPES.has(layer.type) ? shadowHeight : blurHeight;
    if (manualPosition) {
      return {
        left: `${manualPosition.left}px`,
        top: `${manualPosition.top}px`,
      };
    }

    const preferredLeft = panelRect.left - width - 8;
    const fallbackLeft = panelRect.right + 8;
    const left = preferredLeft >= 12
      ? preferredLeft
      : clamp(fallbackLeft, 12, Math.max(12, window.innerWidth - width - 12));

    return {
      left: `${left}px`,
      top: `${clamp(rowRect.top, 12, Math.max(12, window.innerHeight - estimatedHeight - 12))}px`,
    };
  }, [layer.type, manualPosition, panelRect, rowRect]);

  useEffect(() => {
    const onPointerMove = (event) => {
      const dragState = dragRef.current;
      if (!dragState || event.pointerId !== dragState.pointerId) {
        return;
      }

      if (event.cancelable) {
        event.preventDefault();
      }

      const popupRect = popupRef.current?.getBoundingClientRect();
      const popupWidth = popupRect?.width || 260;
      const popupHeight = popupRect?.height || (EFFECTS_SHADOW_TYPES.has(layer.type) ? 212 : 116);
      const nextPosition = {
        left: clamp(
          event.clientX - dragState.offsetX,
          12,
          Math.max(12, window.innerWidth - popupWidth - 12),
        ),
        top: clamp(
          event.clientY - dragState.offsetY,
          12,
          Math.max(12, window.innerHeight - popupHeight - 12),
        ),
      };

      setManualPosition(nextPosition);
      setIsDragging(true);
    };

    const onPointerUp = (event) => {
      const dragState = dragRef.current;
      if (!dragState || event.pointerId !== dragState.pointerId) {
        return;
      }

      dragRef.current = null;
      setIsDragging(false);
    };

    window.addEventListener("pointermove", onPointerMove, true);
    window.addEventListener("pointerup", onPointerUp, true);
    window.addEventListener("pointercancel", onPointerUp, true);

    return () => {
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("pointercancel", onPointerUp, true);
    };
  }, [layer.type]);

  const startPopupDrag = useCallback((event) => {
    if (event.button !== 0) {
      return;
    }

    if (event.target instanceof Element && event.target.closest(".floating-inspector-effects-popup-type, button, input, select, label")) {
      return;
    }

    const popupRect = popupRef.current?.getBoundingClientRect();
    if (!popupRect) {
      return;
    }

    dragRef.current = {
      pointerId: event.pointerId,
      offsetX: event.clientX - popupRect.left,
      offsetY: event.clientY - popupRect.top,
    };
    setManualPosition({
      left: popupRect.left,
      top: popupRect.top,
    });
    setIsDragging(true);
    event.preventDefault();
    event.stopPropagation();
  }, []);

  return (
    <div
      ref={popupRef}
      className={`floating-inspector-effects-popup floating-inspector-popup-anim is-${animationState}${isDragging ? " is-dragging" : ""}`}
      style={popupStyle}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="floating-inspector-effects-popup-navbar" onPointerDown={startPopupDrag}>
        <EffectsTypeSelect
          layer={layer}
          className="floating-inspector-effects-popup-type"
          onChangeType={(nextType) => onPatch(nextEffectTypeLayer(layer, nextType))}
        />
        <button
          type="button"
          className="floating-inspector-effects-popup-close"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onClose();
          }}
          aria-label="Close effect popup"
        >
          <CloseIcon />
        </button>
      </div>
      <div className="floating-inspector-effects-popup-body">
        {EFFECTS_SHADOW_TYPES.has(layer.type) ? (
          <>
            <EffectsPopupColorRow layer={layer} popupId={effectLayerRowPopupId(layer.id)} onPatch={onPatch} />
            <div className="floating-inspector-effects-popup-grid">
              <label className="floating-inspector-effects-popup-field">
                <span>X</span>
                <EffectPopupNumberInput value={layer.x} allowNegative onCommit={(x) => onPatch({ x })} />
              </label>
              <label className="floating-inspector-effects-popup-field">
                <span>Y</span>
                <EffectPopupNumberInput value={layer.y} allowNegative onCommit={(y) => onPatch({ y })} />
              </label>
              <label className="floating-inspector-effects-popup-field">
                <span>Blur</span>
                <EffectPopupNumberInput value={layer.blur} onCommit={(blur) => onPatch({ blur })} />
              </label>
              <label className="floating-inspector-effects-popup-field">
                <span>Spread</span>
                <EffectPopupNumberInput value={layer.spread} allowNegative onCommit={(spread) => onPatch({ spread })} />
              </label>
            </div>
          </>
        ) : (
          <label className="floating-inspector-effects-popup-field is-single">
            <span>Blur</span>
            <EffectPopupNumberInput value={layer.blur} onCommit={(blur) => onPatch({ blur })} />
          </label>
        )}
      </div>
    </div>
  );
}

function EffectsTypeIcon({ type }) {
  if (type === "background-blur") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M14.2998 6C14.8516 6 15.2957 6 15.6543 6.0293C16.0186 6.05907 16.3387 6.12163 16.6348 6.27246C17.1052 6.51214 17.4879 6.89483 17.7275 7.36523C17.8784 7.66133 17.9409 7.98136 17.9707 8.3457C18 8.70429 18 9.14839 18 9.7002V14.2998C18 14.8516 18 15.2957 17.9707 15.6543C17.9409 16.0186 17.8784 16.3387 17.7275 16.6348C17.4879 17.1052 17.1052 17.4879 16.6348 17.7275C16.3387 17.8784 16.0186 17.9409 15.6543 17.9707C15.2957 18 14.8516 18 14.2998 18H9.7002C9.14839 18 8.70429 18 8.3457 17.9707C7.98136 17.9409 7.66133 17.8784 7.36523 17.7275C6.89483 17.4879 6.51214 17.1052 6.27246 16.6348C6.12163 16.3387 6.05907 16.0186 6.0293 15.6543C6 15.2957 6 14.8516 6 14.2998V9.7002C6 9.14839 6 8.70429 6.0293 8.3457C6.05907 7.98136 6.12163 7.66133 6.27246 7.36523C6.51214 6.89483 6.89483 6.51214 7.36523 6.27246C7.66133 6.12163 7.98136 6.05907 8.3457 6.0293C8.70429 6 9.14839 6 9.7002 6H14.2998ZM9.7002 7C9.13189 7 8.73518 7.00019 8.42676 7.02539C8.12471 7.05009 7.95091 7.09613 7.81934 7.16309C7.53709 7.3069 7.3069 7.53709 7.16309 7.81934C7.09613 7.95091 7.05009 8.12471 7.02539 8.42676C7.00019 8.73518 7 9.13189 7 9.7002V14.2998C7 14.8681 7.00019 15.2648 7.02539 15.5732C7.05009 15.8753 7.09613 16.0491 7.16309 16.1807C7.3069 16.4629 7.53709 16.6931 7.81934 16.8369C7.95091 16.9039 8.12471 16.9499 8.42676 16.9746C8.73518 16.9998 9.13189 17 9.7002 17H14.2998C14.8681 17 15.2648 16.9998 15.5732 16.9746C15.8753 16.9499 16.0491 16.9039 16.1807 16.8369C16.4629 16.6931 16.6931 16.4629 16.8369 16.1807C16.9039 16.0491 16.9499 15.8753 16.9746 15.5732C16.9998 15.2648 17 14.8681 17 14.2998V9.7002C17 9.13189 16.9998 8.73518 16.9746 8.42676C16.9499 8.12471 16.9039 7.95091 16.8369 7.81934C16.6931 7.53709 16.4629 7.3069 16.1807 7.16309C16.0491 7.09613 15.8753 7.05009 15.5732 7.02539C15.2648 7.00019 14.8681 7 14.2998 7H9.7002ZM9.5 15.5H8.5V14.5H9.5V15.5ZM12.5 15.5H11.5V14.5H12.5V15.5ZM15.5 15.5H14.5V14.5H15.5V15.5ZM9.5 12.5H8.5V11.5H9.5V12.5ZM12.5 12.5H11.5V11.5H12.5V12.5ZM15.5 12.5H14.5V11.5H15.5V12.5ZM9.5 9.5H8.5V8.5H9.5V9.5ZM12.5 9.5H11.5V8.5H12.5V9.5ZM15.5 9.5H14.5V8.5H15.5V9.5Z"
          fill="currentColor"
        />
      </svg>
    );
  }

  if (type === "layer-blur") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect opacity="0.5" x="6" y="6" width="1" height="1" fill="currentColor" />
        <rect opacity="0.5" x="6" y="8.5" width="1" height="1" fill="currentColor" />
        <rect opacity="0.5" x="6" y="11.5" width="1" height="1" fill="currentColor" />
        <rect opacity="0.5" x="6" y="14.5" width="1" height="1" fill="currentColor" />
        <rect opacity="0.5" x="6" y="17" width="1" height="1" fill="currentColor" />
        <rect opacity="0.5" x="17" y="11.5" width="1" height="1" fill="currentColor" />
        <rect opacity="0.5" x="17" y="14.5" width="1" height="1" fill="currentColor" />
        <rect opacity="0.5" x="17" y="17" width="1" height="1" fill="currentColor" />
        <rect opacity="0.5" x="17" y="8.5" width="1" height="1" fill="currentColor" />
        <rect opacity="0.5" x="17" y="6" width="1" height="1" fill="currentColor" />
        <rect opacity="0.5" x="11.5" y="6" width="1" height="1" fill="currentColor" />
        <rect opacity="0.5" x="11.5" y="17" width="1" height="1" fill="currentColor" />
        <rect x="11.25" y="8.5" width="1.5" height="1" fill="currentColor" />
        <rect x="11.2002" y="14.5" width="1.6" height="1" fill="currentColor" />
        <rect x="11.25" y="11.25" width="1.5" height="1.5" fill="currentColor" />
        <rect opacity="0.5" x="8.75" y="6" width="1" height="1" fill="currentColor" />
        <rect opacity="0.5" x="8.75" y="17" width="1" height="1" fill="currentColor" />
        <rect opacity="0.5" x="14.25" y="6" width="1" height="1" fill="currentColor" />
        <rect opacity="0.5" x="14.25" y="17" width="1" height="1" fill="currentColor" />
        <rect x="8.75" y="8.5" width="1" height="1" fill="currentColor" />
        <rect x="8.75" y="11.25" width="1" height="1.5" fill="currentColor" />
        <rect x="8.75" y="14.5" width="1" height="1" fill="currentColor" />
        <rect x="14.25" y="8.5" width="1" height="1" fill="currentColor" />
        <rect x="14.25" y="11.25" width="1" height="1.5" fill="currentColor" />
        <rect x="14.25" y="14.5" width="1" height="1" fill="currentColor" />
      </svg>
    );
  }

  if (type === "inner-shadow") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="6.5" y="6.5" width="11" height="11" rx="1.5" fill="#ffffff" stroke="currentColor" />
        <path
          opacity="0.3"
          d="M16.4004 7C16.9602 7 17.2402 7.00041 17.4541 7.10938C17.6421 7.20522 17.7948 7.35793 17.8906 7.5459C17.9996 7.75976 18 8.03982 18 8.59961V11H16.9883C16.9763 10.804 16.9511 10.6646 16.8906 10.5459C16.7948 10.3579 16.6421 10.2052 16.4541 10.1094C16.2402 10.0004 15.9602 10 15.4004 10H8.59961C8.03982 10 7.75976 10.0004 7.5459 10.1094C7.35793 10.2052 7.20522 10.3579 7.10938 10.5459C7.04888 10.6646 7.0237 10.804 7.01172 11H6V8.59961C6 8.03982 6.00041 7.75976 6.10938 7.5459C6.20522 7.35793 6.35793 7.20522 6.5459 7.10938C6.75976 7.00041 7.03982 7 7.59961 7H16.4004Z"
          fill="currentColor"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        opacity="0.3"
        d="M6 15H18V17.8C18 18.9201 18 19.4802 17.782 19.908C17.5903 20.2843 17.2843 20.5903 16.908 20.782C16.4802 21 15.9201 21 14.8 21H9.2C8.07989 21 7.51984 21 7.09202 20.782C6.71569 20.5903 6.40973 20.2843 6.21799 19.908C6 19.4802 6 18.9201 6 17.8V15Z"
        fill="currentColor"
      />
      <rect x="6.5" y="6.5" width="11" height="11" rx="1.5" fill="#ffffff" stroke="currentColor" />
    </svg>
  );
}

function EffectsLayerRow({
  layer,
  index,
  popupOpen,
  onStartDrag,
  onPatch,
  onRemove,
  onToggleVisible,
  onTogglePopup,
}) {
  return (
    <div
      className={`floating-inspector-effects-layer${layer.visible ? "" : " is-hidden"}${popupOpen ? " is-open" : ""}`}
      data-effects-layer-index={index}
      data-effects-layer-id={layer.id}
      onClick={() => onTogglePopup()}
    >
      <span className="floating-inspector-effects-icon" aria-hidden="true">
        <EffectsTypeIcon type={layer.type} />
      </span>
      <button type="button" className="floating-inspector-effects-handle" onPointerDown={onStartDrag} aria-label="Reorder effect layer">
        <GripIcon />
      </button>
      <EffectsTypeSelect layer={layer} onChangeType={(nextType) => onPatch(nextEffectTypeLayer(layer, nextType))} />
      <button
        type="button"
        className="floating-inspector-effects-eye"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          onToggleVisible();
        }}
        aria-label={layer.visible ? "Hide effect layer" : "Show effect layer"}
      >
        {layer.visible ? <EyeIcon /> : <CloseEyeIcon />}
      </button>
      <button
        type="button"
        className="floating-inspector-effects-remove"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          onRemove();
        }}
        aria-label="Remove effect layer"
      >
        <MinusIcon />
      </button>
    </div>
  );
}

function EffectsSection({ effects, panelRef, selectedElement, onApplyEffects }) {
  const listRef = useRef(null);
  const pendingEffectsSignatureRef = useRef(null);
  const pendingAddScrollRef = useRef(false);
  const [layers, setLayers] = useState(() => initSerializedEffectsLayersFromSnapshot(effects));
  const [popupLayerId, setPopupLayerId] = useState(null);
  const [renderedPopupLayerId, setRenderedPopupLayerId] = useState(null);
  const [dragState, setDragState] = useState(null);
  const portalContainer = useMemo(() => getFloatingPortalContainer(), [popupLayerId]);
  const { shouldRender: shouldRenderEffectPopup, animationState: effectPopupAnimationState } = useAnimatedVisibility(Boolean(popupLayerId));

  useEffect(() => {
    setLayers(initSerializedEffectsLayersFromSnapshot(effects));
    pendingEffectsSignatureRef.current = null;
    setPopupLayerId(null);
    setRenderedPopupLayerId(null);
    setDragState(null);
  }, [selectedElement]);

  useEffect(() => {
    if (popupLayerId) {
      setRenderedPopupLayerId(popupLayerId);
      return;
    }
    if (!shouldRenderEffectPopup) {
      setRenderedPopupLayerId(null);
    }
  }, [popupLayerId, shouldRenderEffectPopup]);

  useEffect(() => {
    if (popupLayerId || dragState) {
      return;
    }

    const nextLayers = initSerializedEffectsLayersFromSnapshot(effects);
    const nextSignature = effectsLayersSignature(nextLayers);
    if (pendingEffectsSignatureRef.current) {
      if (nextSignature === pendingEffectsSignatureRef.current) {
        pendingEffectsSignatureRef.current = null;
      }
      return;
    }

    if (nextSignature !== effectsLayersSignature(layers)) {
      setLayers(nextLayers);
    }
  }, [dragState, effects, layers, popupLayerId]);

  useEffect(() => {
    const handlePopupOpen = (event) => {
      const currentPopupId = popupLayerId ? effectLayerRowPopupId(popupLayerId) : null;
      if (currentPopupId && event.detail?.popupId !== currentPopupId) {
        setPopupLayerId(null);
      }
    };

    document.addEventListener(SECONDARY_POPUP_OPEN_EVENT, handlePopupOpen);
    return () => {
      document.removeEventListener(SECONDARY_POPUP_OPEN_EVENT, handlePopupOpen);
    };
  }, [popupLayerId]);

  useEffect(() => {
    if (!pendingAddScrollRef.current) {
      return;
    }

    pendingAddScrollRef.current = false;
    const scrollContainer = panelRef.current?.querySelector(".floating-inspector-panel-scroll");
    const rows = Array.from(listRef.current?.querySelectorAll("[data-effects-layer-index]") || []);
    const lastRow = rows[rows.length - 1];
    const rowHeight = lastRow?.getBoundingClientRect().height || 24;
    if (!scrollContainer) {
      return;
    }

    requestAnimationFrame(() => {
      scrollContainer.scrollBy({
        top: rowHeight + 8,
        behavior: "smooth",
      });
    });
  }, [layers.length, panelRef]);

  const commitLayers = (updater) => {
    setLayers((current) => {
      const next = typeof updater === "function" ? updater(current) : updater;
      const normalizedNext = normalizeSerializedEffectsLayers(next);
      const serialized = serializeEffectsLayers(normalizedNext);
      pendingEffectsSignatureRef.current = effectsLayersSignature(normalizedNext);
      onApplyEffects(serialized);
      return normalizedNext;
    });
  };

  const addLayer = () => {
    pendingAddScrollRef.current = true;
    commitLayers((current) => [...current, createEffectLayer("drop-shadow")]);
  };

  const updateLayer = (id, nextLayer) => {
    commitLayers((current) => current.map((layer) => (
      layer.id === id ? createEffectLayer(nextLayer.type, nextLayer) : layer
    )));
  };

  const removeLayer = (id) => {
    commitLayers((current) => current.filter((layer) => layer.id !== id));
  };

  const getDropTarget = (clientY) => {
    const list = listRef.current;
    const rows = Array.from(list?.querySelectorAll("[data-effects-layer-index]") || []);
    if (!rows.length) {
      return { dropIndex: 0, dropTop: 0 };
    }

    const listRect = list.getBoundingClientRect();
    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      const index = Number(row.getAttribute("data-effects-layer-index"));
      if (clientY < rect.top + rect.height / 2) {
        return { dropIndex: index, dropTop: rect.top - listRect.top };
      }
    }

    const lastRect = rows[rows.length - 1].getBoundingClientRect();
    return { dropIndex: rows.length, dropTop: lastRect.bottom - listRect.top };
  };

  useEffect(() => {
    if (!dragState) {
      return;
    }

    const onPointerMove = (event) => {
      const nextTarget = getDropTarget(event.clientY);
      setDragState((current) => current ? { ...current, ...nextTarget } : current);
    };

    const finishDrag = () => {
      commitLayers(reorderEffectsLayers(dragState.originalLayers, dragState.index, dragState.dropIndex));
      setDragState(null);
    };

    const cancelDrag = (event) => {
      if (event.key !== "Escape") {
        return;
      }
      event.preventDefault();
      setLayers(dragState.originalLayers);
      setDragState(null);
    };

    window.addEventListener("pointermove", onPointerMove, true);
    window.addEventListener("pointerup", finishDrag, true);
    window.addEventListener("pointercancel", finishDrag, true);
    window.addEventListener("keydown", cancelDrag, true);

    return () => {
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("pointerup", finishDrag, true);
      window.removeEventListener("pointercancel", finishDrag, true);
      window.removeEventListener("keydown", cancelDrag, true);
    };
  }, [dragState]);

  const startLayerDrag = (event, index) => {
    event.preventDefault();
    event.stopPropagation();
    setPopupLayerId(null);
    const initialTarget = getDropTarget(event.clientY);
    setDragState({
      index,
      ...initialTarget,
      originalLayers: layers,
    });
  };

  const panelRect = panelRef.current?.getBoundingClientRect() || null;
  const popupLayer = renderedPopupLayerId ? layers.find((layer) => layer.id === renderedPopupLayerId) || null : null;
  const popupRowRect = renderedPopupLayerId
    ? listRef.current?.querySelector(`[data-effects-layer-id="${renderedPopupLayerId}"]`)?.getBoundingClientRect() || null
    : null;

  return (
    <section className={`floating-inspector-section floating-inspector-effects-section${layers.length ? "" : " is-empty"}`}>
      <header className="floating-inspector-effects-header">
        <span>Effects</span>
        <div className="floating-inspector-effects-header-actions">
          <button type="button" className="floating-inspector-effects-add" onClick={addLayer} aria-label="Add effect layer">
            <AddIcon />
          </button>
        </div>
      </header>
      {layers.length ? (
        <div className="floating-inspector-effects-list" ref={listRef}>
          {layers.map((layer, index) => (
            <EffectsLayerRow
              key={layer.id}
              layer={layer}
              index={index}
              popupOpen={popupLayerId === layer.id}
              onStartDrag={(event) => startLayerDrag(event, index)}
              onPatch={(nextLayer) => updateLayer(layer.id, nextLayer)}
              onRemove={() => removeLayer(layer.id)}
              onToggleVisible={() => updateLayer(layer.id, { ...layer, visible: !layer.visible })}
              onTogglePopup={() => {
                const nextPopupId = effectLayerRowPopupId(layer.id);
                if (popupLayerId === layer.id) {
                  setPopupLayerId(null);
                  return;
                }
                announceSecondaryPopupOpen(nextPopupId);
                setPopupLayerId(layer.id);
              }}
            />
          ))}
          {dragState ? (
            <div className="floating-inspector-effects-drop-line" style={{ top: `${dragState.dropTop}px` }} />
          ) : null}
        </div>
      ) : null}
      {shouldRenderEffectPopup && popupLayer && popupRowRect && panelRect && portalContainer ? createPortal(
        <EffectsParameterPopup
          layer={popupLayer}
          rowRect={popupRowRect}
          panelRect={panelRect}
          animationState={effectPopupAnimationState}
          onPatch={(patch) => updateLayer(popupLayer.id, { ...popupLayer, ...patch })}
          onClose={() => setPopupLayerId(null)}
        />,
        portalContainer,
      ) : null}
    </section>
  );
}

function normalizeTextAlignState(value, direction) {
  const normalized = String(value ?? "").trim().toLowerCase();
  const isRtl = String(direction ?? "").trim().toLowerCase() === "rtl";
  if (normalized === "left" || normalized === "-webkit-left") {
    return "left";
  }
  if (normalized === "center" || normalized === "-webkit-center") {
    return "center";
  }
  if (normalized === "right" || normalized === "-webkit-right") {
    return "right";
  }
  if (normalized === "start" || normalized === "match-parent" || normalized === "initial" || normalized === "unset" || !normalized) {
    return isRtl ? "right" : "left";
  }
  if (normalized === "end") {
    return isRtl ? "left" : "right";
  }
  return null;
}

function normalizeVerticalAlignState(value) {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (normalized === "top" || normalized === "text-top") {
    return "top";
  }
  if (normalized === "middle" || normalized === "baseline" || normalized === "sub" || normalized === "super" || normalized === "initial" || normalized === "unset" || !normalized) {
    return "middle";
  }
  if (normalized === "bottom" || normalized === "text-bottom") {
    return "bottom";
  }
  return null;
}

function AlignToggleGroup({ textAlign, verticalAlign, direction, onTextAlignChange, onVerticalAlignChange }) {
  const groups = [
    {
      ariaLabel: "Text align",
      value: normalizeTextAlignState(textAlign, direction),
      onChange: onTextAlignChange,
      options: [
        { value: "left", ariaLabel: "Align left", Icon: TextAlignLeftIcon },
        { value: "center", ariaLabel: "Align center", Icon: TextAlignCenterIcon },
        { value: "right", ariaLabel: "Align right", Icon: TextAlignRightIcon },
      ],
    },
    {
      ariaLabel: "Vertical align",
      value: normalizeVerticalAlignState(verticalAlign),
      onChange: onVerticalAlignChange,
      options: [
        { value: "top", ariaLabel: "Align top", Icon: VerticalAlignTopIcon },
        { value: "middle", ariaLabel: "Align middle", Icon: VerticalAlignMiddleIcon },
        { value: "bottom", ariaLabel: "Align bottom", Icon: VerticalAlignBottomIcon },
      ],
    },
  ];

  return (
    <div className="floating-inspector-align-group" aria-label="Typography alignment">
      {groups.map((group) => (
        <div className="floating-inspector-align-segment" role="group" aria-label={group.ariaLabel} key={group.ariaLabel}>
          {group.options.map(({ value, ariaLabel, Icon }) => (
            <button
              key={value}
              type="button"
              className={`floating-inspector-align-btn${group.value === value ? " is-active" : ""}`}
              aria-label={ariaLabel}
              aria-pressed={group.value === value}
              onClick={() => group.onChange(value)}
            >
              <Icon />
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

function TextAlignLeftIcon() {
  return (
    <svg viewBox="0 0 14 14" aria-hidden="true">
      <path
        d="M2 3H12V4H2V3ZM2 6H9V7H2V6ZM2 9H12V10H2V9Z"
        fill="currentColor"
      />
    </svg>
  );
}

function TextAlignCenterIcon() {
  return (
    <svg viewBox="0 0 14 14" aria-hidden="true">
      <path
        d="M2 3H12V4H2V3ZM3.5 6H10.5V7H3.5V6ZM2 9H12V10H2V9Z"
        fill="currentColor"
      />
    </svg>
  );
}

function TextAlignRightIcon() {
  return (
    <svg viewBox="0 0 14 14" aria-hidden="true">
      <path
        d="M2 3H12V4H2V3ZM5 6H12V7H5V6ZM2 9H12V10H2V9Z"
        fill="currentColor"
      />
    </svg>
  );
}

function VerticalAlignTopIcon() {
  return (
    <svg viewBox="0 0 14 14" aria-hidden="true">
      <path
        d="M3 2H11V3H3V2ZM7.5 12H6.5V5.9L4.75 7.65L4.04 6.94L7 3.98L9.96 6.94L9.25 7.65L7.5 5.9V12Z"
        fill="currentColor"
      />
    </svg>
  );
}

function VerticalAlignMiddleIcon() {
  return (
    <svg viewBox="0 0 14 14" aria-hidden="true">
      <path
        d="M3 6.5H11V7.5H3V6.5ZM7.5 1.5V4.1L9.25 2.35L9.96 3.06L7 6.02L4.04 3.06L4.75 2.35L6.5 4.1V1.5H7.5ZM6.5 12.5V9.9L4.75 11.65L4.04 10.94L7 7.98L9.96 10.94L9.25 11.65L7.5 9.9V12.5H6.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

function VerticalAlignBottomIcon() {
  return (
    <svg viewBox="0 0 14 14" aria-hidden="true">
      <path
        d="M3 11H11V12H3V11ZM6.5 2H7.5V8.1L9.25 6.35L9.96 7.06L7 10.02L4.04 7.06L4.75 6.35L6.5 8.1V2Z"
        fill="currentColor"
      />
    </svg>
  );
}

function GripIcon() {
  return (
    <svg viewBox="0 0 8 12" aria-hidden="true">
      <path
        d="M0 2H8V3H0V2ZM0 5.5H8V6.5H0V5.5ZM0 9H8V10H0V9Z"
        fill="currentColor"
      />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg viewBox="0 0 14 14" aria-hidden="true">
      <path d="M4.5 5.75L7 8.25L9.5 5.75" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function StrokeWidthIcon() {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true">
      <path d="M1 3H11M1 6H11M1 9H11" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
    </svg>
  );
}

function StrokeSlidersIcon() {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true">
      <path d="M3 2V10M9 2V10M1 4H5M7 8H11" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
      <circle cx="3" cy="4" r="1.4" fill="currentColor" />
      <circle cx="9" cy="8" r="1.4" fill="currentColor" />
    </svg>
  );
}

function StrokeSidesIcon({ mode }) {
  const isTop = mode === "top";
  const isBottom = mode === "bottom";
  const isLeft = mode === "left";
  const isRight = mode === "right";
  const isAll = mode === "all";
  const isCustom = mode === "custom";

  if (isAll || isCustom) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path
          d="M17 6C17.5523 6 18 6.44772 18 7V17C18 17.5523 17.5523 18 17 18H7C6.44772 18 6 17.5523 6 17V7C6 6.44772 6.44772 6 7 6H17ZM7 17H17V7H7V17ZM16 16H8V8H16V16ZM9 15H15V9H9V15Z"
          fill="currentColor"
        />
      </svg>
    );
  }

  if (isTop) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path
          d="M8.00049 16.0005H8.25049V17.0005H7.00049V15.7925H8.00049V16.0005ZM11.2505 17.0005H9.75049V16.0005H11.2505V17.0005ZM14.2505 17.0005H12.7505V16.0005H14.2505V17.0005ZM17.0005 17.0005H15.7505V16.0005H16.0005V15.7925H17.0005V17.0005ZM8.00049 14.3755H7.00049V12.9585H8.00049V14.3755ZM17.0005 14.3755H16.0005V12.9585H17.0005V14.3755ZM8.00049 11.5425H7.00049V10.1255H8.00049V11.5425ZM17.0005 11.5425H16.0005V10.1255H17.0005V11.5425ZM17.0005 5.99951C17.5525 5.99978 18.0005 6.44837 18.0005 7.00049V8.00049C18.0002 8.55239 17.5524 9.00022 17.0005 9.00049H7.00049C6.44837 9.00049 5.99978 8.55255 5.99951 8.00049V7.00049C5.99951 6.4482 6.4482 5.99951 7.00049 5.99951H17.0005ZM7.00049 8.00049H17.0005V7.00049H7.00049V8.00049Z"
          fill="currentColor"
        />
      </svg>
    );
  }

  if (isBottom || isLeft || isRight) {
    const rotation = isBottom ? "rotate(180 12 12)" : isLeft ? "rotate(-90 12 12)" : "rotate(90 12 12)";
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none" xmlns="http://www.w3.org/2000/svg">
        <g transform={rotation}>
          <path
            d="M8.00049 16.0005H8.25049V17.0005H7.00049V15.7925H8.00049V16.0005ZM11.2505 17.0005H9.75049V16.0005H11.2505V17.0005ZM14.2505 17.0005H12.7505V16.0005H14.2505V17.0005ZM17.0005 17.0005H15.7505V16.0005H16.0005V15.7925H17.0005V17.0005ZM8.00049 14.3755H7.00049V12.9585H8.00049V14.3755ZM17.0005 14.3755H16.0005V12.9585H17.0005V14.3755ZM8.00049 11.5425H7.00049V10.1255H8.00049V11.5425ZM17.0005 11.5425H16.0005V10.1255H17.0005V11.5425ZM17.0005 5.99951C17.5525 5.99978 18.0005 6.44837 18.0005 7.00049V8.00049C18.0002 8.55239 17.5524 9.00022 17.0005 9.00049H7.00049C6.44837 9.00049 5.99978 8.55255 5.99951 8.00049V7.00049C5.99951 6.4482 6.4482 5.99951 7.00049 5.99951H17.0005ZM7.00049 8.00049H17.0005V7.00049H7.00049V8.00049Z"
            fill="currentColor"
          />
        </g>
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 12 12" aria-hidden="true">
      <rect x="2" y="2" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="2 1.5" />
      {isTop ? <path d="M2 2.5H10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /> : null}
      {isBottom ? <path d="M2 9.5H10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /> : null}
      {isLeft ? <path d="M2.5 2V10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /> : null}
      {isRight ? <path d="M9.5 2V10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /> : null}
    </svg>
  );
}

function StrokeDirectionIcon({ side }) {
  const rotation = side === "top" ? null : side === "right" ? "rotate(90 12 12)" : side === "bottom" ? "rotate(180 12 12)" : "rotate(-90 12 12)";
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none" xmlns="http://www.w3.org/2000/svg">
      <g transform={rotation || undefined}>
        <path
          d="M8.00049 16.0005H8.25049V17.0005H7.00049V15.7925H8.00049V16.0005ZM11.2505 17.0005H9.75049V16.0005H11.2505V17.0005ZM14.2505 17.0005H12.7505V16.0005H14.2505V17.0005ZM17.0005 17.0005H15.7505V16.0005H16.0005V15.7925H17.0005V17.0005ZM8.00049 14.3755H7.00049V12.9585H8.00049V14.3755ZM17.0005 14.3755H16.0005V12.9585H17.0005V14.3755ZM8.00049 11.5425H7.00049V10.1255H8.00049V11.5425ZM17.0005 11.5425H16.0005V10.1255H17.0005V11.5425ZM17.0005 5.99951C17.5525 5.99978 18.0005 6.44837 18.0005 7.00049V8.00049C18.0002 8.55239 17.5524 9.00022 17.0005 9.00049H7.00049C6.44837 9.00049 5.99978 8.55255 5.99951 8.00049V7.00049C5.99951 6.4482 6.4482 5.99951 7.00049 5.99951H17.0005ZM7.00049 8.00049H17.0005V7.00049H7.00049V8.00049Z"
          fill="currentColor"
        />
      </g>
    </svg>
  );
}

function AddIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12.5 11.5H17.5V12.5H12.5V17.5H11.5V12.5H6.5V11.5H11.5V6.5H12.5V11.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none">
      <path
        d="M12 7C16.6261 7 18.423 10.486 18.8555 11.5273C18.9802 11.8277 18.9846 12.1618 18.8653 12.4658C18.4519 13.5188 16.7211 17 12 17C7.27898 17 5.54821 13.5188 5.13481 12.4658C5.01549 12.1618 5.01984 11.8277 5.14457 11.5273C5.57713 10.486 7.37402 7 12 7ZM12 8C7.99916 8 6.45246 10.984 6.06742 11.9111C6.0416 11.9733 6.04146 12.0381 6.06547 12.0996C6.42688 13.0204 7.90552 16 12 16C16.0946 16 17.5732 13.0204 17.9346 12.0996C17.9586 12.0381 17.9585 11.9733 17.9327 11.9111C17.5476 10.984 16.0009 8 12 8ZM12 9.75C13.2427 9.75 14.25 10.7574 14.25 12C14.25 13.2426 13.2427 14.25 12 14.25C10.7574 14.25 9.75004 13.2426 9.75004 12C9.75004 10.7574 10.7574 9.75 12 9.75ZM12 10.75C11.3097 10.75 10.75 11.3096 10.75 12C10.75 12.6904 11.3097 13.25 12 13.25C12.6904 13.25 13.25 12.6904 13.25 12C13.25 11.3096 12.6904 10.75 12 10.75Z"
        fill="currentColor"
      />
    </svg>
  );
}

function CloseEyeIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none">
      <path
        d="M18.0332 8.85107L18.9668 9.20654V9.20947C18.9664 9.21059 18.9654 9.21183 18.9648 9.21338C18.9636 9.21665 18.962 9.22094 18.96 9.22607C18.9558 9.2364 18.9498 9.25055 18.9424 9.26807C18.9276 9.30305 18.9064 9.35191 18.8779 9.4126C18.8208 9.53438 18.7349 9.70471 18.6162 9.90674C18.3791 10.3104 18.008 10.8463 17.4707 11.3823C17.4035 11.4494 17.3332 11.5158 17.2607 11.5825L18.3535 12.6753L17.6465 13.3823L16.4746 12.2104C15.9359 12.5826 15.2972 12.9143 14.5459 13.1519L14.9854 14.9077L14.0146 15.1499L13.5742 13.3892C13.0887 13.4765 12.5651 13.5288 12 13.5288C11.4345 13.5288 10.9106 13.4766 10.4248 13.3892L9.98535 15.1499L9.01465 14.9077L9.45312 13.1519C8.7019 12.9142 8.06301 12.5826 7.52441 12.2104L6.35352 13.3823L5.64648 12.6753L6.73828 11.5825C6.66606 11.516 6.59636 11.4492 6.5293 11.3823C5.99203 10.8463 5.62092 10.3104 5.38379 9.90674C5.26514 9.70471 5.17916 9.53438 5.12207 9.4126C5.09362 9.35191 5.07236 9.30305 5.05762 9.26807C5.05023 9.25055 5.04417 9.2364 5.04004 9.22607C5.03798 9.22094 5.03643 9.21665 5.03516 9.21338C5.03455 9.21183 5.03363 9.21059 5.0332 9.20947V9.20654L5.9668 8.85107C5.96711 8.85186 5.96807 8.85329 5.96875 8.85498C5.97069 8.85983 5.97464 8.86789 5.97949 8.87939C5.98941 8.90293 6.00465 8.94036 6.02734 8.98877C6.07277 9.08566 6.14463 9.22814 6.24609 9.40088C6.44948 9.74712 6.77033 10.2114 7.23535 10.6753C8.15805 11.5957 9.66082 12.5288 12 12.5288C14.3392 12.5288 15.8419 11.5957 16.7646 10.6753C17.2297 10.2114 17.5505 9.74712 17.7539 9.40088C17.8554 9.22814 17.9272 9.08566 17.9727 8.98877C17.9953 8.94036 18.0106 8.90293 18.0205 8.87939C18.0254 8.86789 18.0293 8.85983 18.0312 8.85498C18.0322 8.85258 18.033 8.85067 18.0332 8.8501V8.85107Z"
        fill="currentColor"
      />
    </svg>
  );
}

function MinusIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none">
      <path
        d="M17.5 11.5V12.5H6.5V11.5H17.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

function LineHeightIcon() {
  return (
    <svg viewBox="0 0 14 14">
      <path
        d="M12.5 13H1.5V12H12.5V13ZM9.9707 10.332L9.0293 10.668L8.43359 9H5.56641L4.9707 10.668L4.0293 10.332L6.5293 3.33203H7.4707L9.9707 10.332ZM5.92383 8H8.07617L7 4.98535L5.92383 8ZM12.5 2H1.5V1H12.5V2Z"
        fill="currentColor"
      />
    </svg>
  );
}

function LetterSpacingIcon() {
  return (
    <svg viewBox="0 0 14 14">
      <path
        d="M2 12.5H1V1.5H2V12.5ZM13 12.5H12V1.5H13V12.5ZM9.46387 9.31445L8.53613 9.68555L8.06152 8.5H5.93848L5.46387 9.68555L4.53613 9.31445L6.53613 4.31445H7.46387L9.46387 9.31445ZM6.33789 7.5H7.66211L7 5.84473L6.33789 7.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

function RadiusIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M7 14.5C7 14.9728 6.99998 15.3026 7.01758 15.5605C7.03488 15.8138 7.06759 15.9616 7.11426 16.0742C7.26649 16.4416 7.55839 16.7335 7.92578 16.8857C8.03844 16.9324 8.18615 16.9651 8.43945 16.9824C8.6974 17 9.02722 17 9.5 17V18C9.0411 18 8.67188 17.9999 8.37207 17.9795C8.0677 17.9587 7.79782 17.9151 7.54297 17.8096C6.93066 17.5558 6.44416 17.0693 6.19043 16.457C6.08487 16.2022 6.04127 15.9323 6.02051 15.6279C6.00007 15.3281 6 14.9589 6 14.5H7ZM18 14.5C18 14.9589 17.9999 15.3281 17.9795 15.6279C17.9587 15.9323 17.9151 16.2022 17.8096 16.457C17.5558 17.0693 17.0693 17.5558 16.457 17.8096C16.2022 17.9151 15.9323 17.9587 15.6279 17.9795C15.3281 17.9999 14.9589 18 14.5 18V17C14.9728 17 15.3026 17 15.5605 16.9824C15.8138 16.9651 15.9616 16.9324 16.0742 16.8857C16.4416 16.7335 16.7335 16.4416 16.8857 16.0742C16.9324 15.9616 16.9651 15.8138 16.9824 15.5605C17 15.3026 17 14.9728 17 14.5H18ZM9.5 7C9.02722 7 8.6974 6.99998 8.43945 7.01758C8.18615 7.03488 8.03844 7.06759 7.92578 7.11426C7.55839 7.26649 7.26649 7.55839 7.11426 7.92578C7.06759 8.03844 7.03488 8.18615 7.01758 8.43945C6.99998 8.6974 7 9.02722 7 9.5H6C6 9.0411 6.00007 8.67188 6.02051 8.37207C6.04127 8.0677 6.08487 7.79782 6.19043 7.54297C6.44416 6.93066 6.93066 6.44416 7.54297 6.19043C7.79782 6.08487 8.0677 6.04127 8.37207 6.02051C8.67188 6.00007 9.0411 6 9.5 6V7ZM14.5 6C14.9589 6 15.3281 6.00007 15.6279 6.02051C15.9323 6.04127 16.2022 6.08487 16.457 6.19043C17.0693 6.44416 17.5558 6.93066 17.8096 7.54297C17.9151 7.79782 17.9587 8.0677 17.9795 8.37207C17.9999 8.67188 18 9.0411 18 9.5H17C17 9.02722 17 8.6974 16.9824 8.43945C16.9651 8.18615 16.9324 8.03844 16.8857 7.92578C16.7335 7.55839 16.4416 7.26649 16.0742 7.11426C15.9616 7.06759 15.8138 7.03488 15.5605 7.01758C15.3026 6.99998 14.9728 7 14.5 7V6Z"
        fill="currentColor"
      />
    </svg>
  );
}

function CustomRadiusIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M7 14.5C7 14.9728 6.99998 15.3026 7.01758 15.5605C7.03488 15.8138 7.06759 15.9616 7.11426 16.0742C7.26649 16.4416 7.55839 16.7335 7.92578 16.8857C8.03844 16.9324 8.18615 16.9651 8.43945 16.9824C8.6974 17 9.02722 17 9.5 17V18C9.0411 18 8.67188 17.9999 8.37207 17.9795C8.0677 17.9587 7.79782 17.9151 7.54297 17.8096C6.93066 17.5558 6.44416 17.0693 6.19043 16.457C6.08487 16.2022 6.04127 15.9323 6.02051 15.6279C6.00007 15.3281 6 14.9589 6 14.5H7ZM18 14.5C18 14.9589 17.9999 15.3281 17.9795 15.6279C17.9587 15.9323 17.9151 16.2022 17.8096 16.457C17.5558 17.0693 17.0693 17.5558 16.457 17.8096C16.2022 17.9151 15.9323 17.9587 15.6279 17.9795C15.3281 17.9999 14.9589 18 14.5 18V17C14.9728 17 15.3026 17 15.5605 16.9824C15.8138 16.9651 15.9616 16.9324 16.0742 16.8857C16.4416 16.7335 16.7335 16.4416 16.8857 16.0742C16.9324 15.9616 16.9651 15.8138 16.9824 15.5605C17 15.3026 17 14.9728 17 14.5H18ZM9.5 7C9.02722 7 8.6974 6.99998 8.43945 7.01758C8.18615 7.03488 8.03844 7.06759 7.92578 7.11426C7.55839 7.26649 7.26649 7.55839 7.11426 7.92578C7.06759 8.03844 7.03488 8.18615 7.01758 8.43945C6.99998 8.6974 7 9.02722 7 9.5H6C6 9.0411 6.00007 8.67188 6.02051 8.37207C6.04127 8.0677 6.08487 7.79782 6.19043 7.54297C6.44416 6.93066 6.93066 6.44416 7.54297 6.19043C7.79782 6.08487 8.0677 6.04127 8.37207 6.02051C8.67188 6.00007 9.0411 6 9.5 6V7ZM14.5 6C14.9589 6 15.3281 6.00007 15.6279 6.02051C15.9323 6.04127 16.2022 6.08487 16.457 6.19043C17.0693 6.44416 17.5558 6.93066 17.8096 7.54297C17.9151 7.79782 17.9587 8.0677 17.9795 8.37207C17.9999 8.67188 18 9.0411 18 9.5H17C17 9.02722 17 8.6974 16.9824 8.43945C16.9651 8.18615 16.9324 8.03844 16.8857 7.92578C16.7335 7.55839 16.4416 7.26649 16.0742 7.11426C15.9616 7.06759 15.8138 7.03488 15.5605 7.01758C15.3026 6.99998 14.9728 7 14.5 7V6Z"
        fill="currentColor"
      />
    </svg>
  );
}

function RadiusCornerIcon({ corner }) {
  const transforms = {
    topLeft: "rotate(0 12 12)",
    topRight: "rotate(90 12 12)",
    bottomRight: "rotate(180 12 12)",
    bottomLeft: "rotate(270 12 12)",
  };

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <g transform={transforms[corner] || transforms.topLeft}>
        <path
          d="M8.25 13.5498C8.25 12.7181 8.25006 12.0643 8.29297 11.5391C8.33637 11.0079 8.42645 10.5642 8.63184 10.1611C8.96738 9.50262 9.50262 8.96738 10.1611 8.63184C10.5642 8.42645 11.0079 8.33637 11.5391 8.29297C12.0643 8.25006 12.7181 8.25 13.5498 8.25H15.75V9.25H13.5498C12.7016 9.25 12.0953 9.25024 11.6201 9.28906C11.151 9.3274 10.8538 9.40094 10.6152 9.52246C10.1448 9.76214 9.76214 10.1448 9.52246 10.6152C9.40094 10.8538 9.3274 11.151 9.28906 11.6201C9.25024 12.0953 9.25 12.7016 9.25 13.5498V15.75H8.25V13.5498Z"
          fill="currentColor"
        />
      </g>
    </svg>
  );
}

// ─── Auto Layout icons ───────────────────────────────────────────────────────

function AutoLayoutOffIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M10 6C10.5523 6 11 6.44772 11 7V17C11 17.5523 10.5523 18 10 18H7C6.44772 18 6 17.5523 6 17V7C6 6.44772 6.44772 6 7 6H10ZM16 15H18V16H16V18H15V16H13V15H15V13H16V15ZM7 17H10V7H7V17ZM17 6C17.5523 6 18 6.44772 18 7V10C18 10.5523 17.5523 11 17 11H14C13.4477 11 13 10.5523 13 10V7C13 6.44772 13.4477 6 14 6H17ZM14 10H17V7H14V10Z" fill="currentColor" />
    </svg>
  );
}

function AutoLayoutOnIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M9.95947 6C10.5118 6 10.9595 6.44772 10.9595 7V17C10.9595 17.5523 10.5118 18 9.95947 18H6.95947C6.40719 18 5.95947 17.5523 5.95947 17V7C5.95947 6.44772 6.40719 6 6.95947 6H9.95947ZM18.0405 13.9355L17.7202 14.3203L15.2202 17.3203L14.8696 17.7402L12.6294 15.5L13.3364 14.793L14.8022 16.2588L16.9526 13.6797L17.272 13.2959L18.0405 13.9355ZM6.95947 17H9.95947V7H6.95947V17ZM16.9595 6C17.5118 6 17.9595 6.44772 17.9595 7V10C17.9595 10.5523 17.5118 11 16.9595 11H13.9595C13.4072 11 12.9595 10.5523 12.9595 10V7C12.9595 6.44772 13.4072 6 13.9595 6H16.9595ZM13.9595 10H16.9595V7H13.9595V10Z" fill="currentColor" />
    </svg>
  );
}

function LayoutVerticalIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M15.8965 16.1895L17.3965 14.6895L18.1035 15.3965L15.3965 18.1035L12.6895 15.3965L13.3965 14.6895L14.8965 16.1895V5.89648H15.8965V16.1895ZM9.89648 12.8965C10.4488 12.8965 10.8965 13.3442 10.8965 13.8965V16.8965C10.8965 17.4488 10.4488 17.8965 9.89648 17.8965H6.89648C6.3442 17.8965 5.89648 17.4488 5.89648 16.8965V13.8965C5.89648 13.3442 6.3442 12.8965 6.89648 12.8965H9.89648ZM6.89648 16.8965H9.89648V13.8965H6.89648V16.8965ZM9.89648 5.89648C10.4488 5.89648 10.8965 6.3442 10.8965 6.89648V9.89648C10.8965 10.4488 10.4488 10.8965 9.89648 10.8965H6.89648C6.3442 10.8965 5.89648 10.4488 5.89648 9.89648V6.89648C5.89648 6.3442 6.3442 5.89648 6.89648 5.89648H9.89648ZM6.89648 9.89648H9.89648V6.89648H6.89648V9.89648Z" fill="currentColor" />
    </svg>
  );
}

function LayoutHorizontalIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M18.1069 15.2979L15.3999 18.0049L14.6929 17.2979L16.1929 15.7979H5.8999V14.7979H16.1929L14.6929 13.2979L15.3999 12.5908L18.1069 15.2979ZM9.89307 5.99512C10.4454 5.99512 10.8931 6.44283 10.8931 6.99512V9.99512C10.8931 10.5474 10.4454 10.9951 9.89307 10.9951H6.89307C6.34078 10.9951 5.89307 10.5474 5.89307 9.99512V6.99512C5.89307 6.44283 6.34078 5.99512 6.89307 5.99512H9.89307ZM16.8931 5.99512C17.4454 5.99512 17.8931 6.44283 17.8931 6.99512V9.99512C17.8931 10.5474 17.4454 10.9951 16.8931 10.9951H13.8931C13.3408 10.9951 12.8931 10.5474 12.8931 9.99512V6.99512C12.8931 6.44283 13.3408 5.99512 13.8931 5.99512H16.8931ZM6.89307 9.99512H9.89307V6.99512H6.89307V9.99512ZM13.8931 9.99512H16.8931V6.99512H13.8931V9.99512Z" fill="currentColor" />
    </svg>
  );
}

function AutoLineChangeIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M13.5752 7.08984C15.5082 7.08984 17.0752 8.65685 17.0752 10.5898C17.0752 12.5228 15.5082 14.0898 13.5752 14.0898H8.64258L10.459 16.2695L9.69141 16.9102L7.19141 13.9102L6.9248 13.5898L7.19141 13.2695L9.69141 10.2695L10.459 10.9102L8.64258 13.0898H13.5752C14.9559 13.0898 16.0752 11.9706 16.0752 10.5898C16.0752 9.20913 14.9559 8.08984 13.5752 8.08984H11.5752V7.08984H13.5752Z" fill="currentColor" />
    </svg>
  );
}

function PaddingAxisIcon({ rotation = 0 }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <g transform={`rotate(${rotation} 12 12)`}>
        <path d="M8 16.5H7V7.5H8V16.5ZM17 16.5H16V7.5H17V16.5ZM13 10C13.5523 10 14 10.4477 14 11V13C14 13.5523 13.5523 14 13 14H11C10.4477 14 10 13.5523 10 13V11C10 10.4477 10.4477 10 11 10H13ZM11 13H13V11H11V13Z" fill="currentColor" />
      </g>
    </svg>
  );
}

function PaddingHIcon() {
  return <PaddingAxisIcon />;
}

function PaddingVIcon() {
  return <PaddingAxisIcon rotation={90} />;
}

function PaddingSideIcon({ rotation = 0 }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <g transform={`rotate(${rotation} 12 12)`}>
        <path d="M8 16.5H7V7.5H8V16.5ZM13 10C13.5523 10 14 10.4477 14 11V13C14 13.5523 13.5523 14 13 14H11C10.4477 14 10 13.5523 10 13V11C10 10.4477 10.4477 10 11 10H13ZM11 13H13V11H11V13Z" fill="currentColor" />
      </g>
    </svg>
  );
}

function PaddingIndividualIcon() {
  return (
    <svg width="24" height="24" viewBox="6 6 12 12" fill="none" aria-hidden="true">
      <path d="M14.5 17H9.5V16H14.5V17ZM8 14.5H7V9.5H8V14.5ZM17 14.5H16V9.5H17V14.5ZM14.5 8H9.5V7H14.5V8Z" fill="currentColor" />
    </svg>
  );
}

function GapIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M15.5 14.5C16.0523 14.5 16.5 14.9477 16.5 15.5V16H15.5V15.5H8.5V16H7.5V15.5C7.5 14.9477 7.94772 14.5 8.5 14.5H15.5ZM14.5 12.5H9.5V11.5H14.5V12.5ZM8.5 8.5H15.5V8H16.5V8.5C16.5 9.05228 16.0523 9.5 15.5 9.5H8.5C7.94772 9.5 7.5 9.05228 7.5 8.5V8H8.5V8.5Z" fill="currentColor" />
    </svg>
  );
}

function LockRatioIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M17 6C17.5523 6 18 6.44772 18 7V17C18 17.5523 17.5523 18 17 18H7C6.44772 18 6 17.5523 6 17V7C6 6.44772 6.44772 6 7 6H17ZM7 17H17V7H7V17ZM15 14C15 14.5523 14.5523 15 14 15H12.5V14H14V12.5H15V14ZM11.5 10H10V11.5H9V10C9 9.44772 9.44772 9 10 9H11.5V10Z" fill="currentColor" />
    </svg>
  );
}

// ─── Alignment grid ──────────────────────────────────────────────────────────

const ALIGN_VALUES = ['flex-start', 'center', 'flex-end'];

function gridToCSS(row, col, dir) {
  return dir === 'column'
    ? { alignItems: ALIGN_VALUES[col], justifyContent: ALIGN_VALUES[row] }
    : { alignItems: ALIGN_VALUES[row], justifyContent: ALIGN_VALUES[col] };
}

function cssToGrid(ai, jc, dir) {
  const a = ALIGN_VALUES.indexOf(ai), j = ALIGN_VALUES.indexOf(jc);
  if (a === -1 || j === -1) return null;
  return dir === 'column' ? { row: j, col: a } : { row: a, col: j };
}

function AlignmentGrid({ alignItems, justifyContent, flexDirection, onCommit }) {
  const active = cssToGrid(alignItems, justifyContent, flexDirection);
  return (
    <div className="floating-inspector-align-grid">
      {[0, 1, 2].flatMap((row) => [0, 1, 2].map((col) => {
        const isActive = active?.row === row && active?.col === col;
        const css = gridToCSS(row, col, flexDirection);
        return (
          <button
            key={`${row}-${col}`}
            type="button"
            className={`floating-inspector-align-dot${isActive ? ' is-active' : ''}`}
            onClick={() => onCommit(css.alignItems, css.justifyContent)}
            onPointerDown={(e) => e.stopPropagation()}
          />
        );
      }))}
    </div>
  );
}

// ─── Mini numeric input (commit-on-blur/enter + arrow-step) ──────────────────

function MiniNumericInput({ value, className, onCommit }) {
  const [draft, setDraft] = useState(() => stripPxSuffix(value));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setDraft(stripPxSuffix(value));
    }
  }, [isFocused, value]);

  const commit = (v) => {
    const trimmed = String(v ?? draft).trim();
    onCommit(trimmed);
  };

  const onKeyDown = (event) => {
    const input = event.currentTarget;
    const key = event.key === ',' ? '.' : event.key;

    // Handle printable characters manually — onInput is unreliable in Preact+shadow DOM
    if (!event.metaKey && !event.ctrlKey && !event.altKey && (/^\d$/.test(key) || key === '.' || key === '-')) {
      event.preventDefault();
      const next = insertAtSelection(draft, input, key);
      const cursor = getSelectionStart(input, draft.length) + key.length;
      setDraft(next);
      queueMicrotask(() => input.setSelectionRange(cursor, cursor));
      return;
    }

    // Backspace
    if (key === 'Backspace' && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      const start = input.selectionStart ?? draft.length;
      const end = input.selectionEnd ?? draft.length;
      let next, cursor;
      if (start !== end) {
        next = draft.slice(0, start) + draft.slice(end);
        cursor = start;
      } else if (start > 0) {
        next = draft.slice(0, start - 1) + draft.slice(start);
        cursor = start - 1;
      } else {
        return;
      }
      setDraft(next);
      queueMicrotask(() => input.setSelectionRange(cursor, cursor));
      return;
    }

    // Delete
    if (key === 'Delete' && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      const start = input.selectionStart ?? draft.length;
      const end = input.selectionEnd ?? draft.length;
      let next, cursor;
      if (start !== end) {
        next = draft.slice(0, start) + draft.slice(end);
        cursor = start;
      } else if (end < draft.length) {
        next = draft.slice(0, start) + draft.slice(end + 1);
        cursor = start;
      } else {
        return;
      }
      setDraft(next);
      queueMicrotask(() => input.setSelectionRange(cursor, cursor));
      return;
    }

    if (key === 'Enter') {
      commit(draft);
      event.currentTarget.blur();
      return;
    }

    if (key === 'ArrowUp' || key === 'ArrowDown') {
      const match = String(draft || '').trim().match(/^-?\d+(\.\d+)?/);
      if (!match) return;
      event.preventDefault();
      const delta = event.shiftKey ? 10 : 1;
      const sign = key === 'ArrowUp' ? 1 : -1;
      const next = String(Math.round(Number(match[0]) + sign * delta));
      setDraft(next);
      onCommit(next);
    }
  };

  return (
    <input
      type="text"
      className={className}
      value={draft}
      inputMode="decimal"
      onFocus={(e) => { setIsFocused(true); e.currentTarget.select(); }}
      onInput={(e) => setDraft(e.currentTarget.value)}
      onBlur={() => { setIsFocused(false); commit(draft); }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => { e.stopPropagation(); onKeyDown(e); }}
    />
  );
}

// ─── Radius ─────────────────────────────────────────────────────────────────

const RADIUS_CORNER_FIELDS = [
  {
    key: "borderTopLeftRadius",
    property: "border-top-left-radius",
    label: "Top left radius",
    corner: "topLeft",
  },
  {
    key: "borderTopRightRadius",
    property: "border-top-right-radius",
    label: "Top right radius",
    corner: "topRight",
  },
  {
    key: "borderBottomRightRadius",
    property: "border-bottom-right-radius",
    label: "Bottom right radius",
    corner: "bottomRight",
  },
  {
    key: "borderBottomLeftRadius",
    property: "border-bottom-left-radius",
    label: "Bottom left radius",
    corner: "bottomLeft",
  },
];

function normalizeRadiusDraft(value) {
  const draft = String(value ?? "").trim();
  return draft ? `${numericCssDraft(draft)}px` : "";
}

function RadiusInput({ value, displayValue = value, icon, label, onCommit, mixed = false }) {
  return (
    <label className="floating-inspector-radius-input-shell" aria-label={label}>
      <span className="floating-inspector-radius-input-icon" aria-hidden="true">
        {icon}
      </span>
      <MiniNumericInput
        value={displayValue}
        className="floating-inspector-radius-input"
        onCommit={(draft) => {
          const normalizedDraft = String(draft ?? "").trim().toLowerCase();
          if (mixed && normalizedDraft === "mix") {
            return;
          }
          onCommit(normalizeRadiusDraft(draft));
        }}
      />
    </label>
  );
}

function RadiusSection({ shape, selectedElement, onCommitStyle }) {
  const [customRadius, setCustomRadius] = useState(false);
  const prevElementRef = useRef(null);

  useEffect(() => {
    if (prevElementRef.current !== selectedElement) {
      prevElementRef.current = selectedElement;
      setCustomRadius(false);
    }
  }, [selectedElement]);

  const borderRadius = shape?.borderRadius || "";
  const cornerValues = RADIUS_CORNER_FIELDS.map((field) => shape?.[field.key] || borderRadius || "");
  const normalizedCornerValues = cornerValues.map((value) => stripPxSuffix(value));
  const isMixedRadius = normalizedCornerValues.some((value) => value !== normalizedCornerValues[0]);
  const mainRadiusDisplayValue = isMixedRadius ? "Mix" : stripPxSuffix(borderRadius);

  return (
    <Section title="Radius">
      <div className="floating-inspector-radius-row">
        <RadiusInput
          label="Radius"
          value={borderRadius}
          displayValue={mainRadiusDisplayValue}
          icon={<RadiusIcon />}
          mixed={isMixedRadius}
          onCommit={(nextValue) => onCommitStyle("border-radius", nextValue)}
        />
        <button
          type="button"
          className={`floating-inspector-radius-custom-toggle${customRadius ? " is-active" : ""}`}
          aria-label="Custom radius"
          aria-pressed={customRadius}
          onClick={() => setCustomRadius((current) => !current)}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <CustomRadiusIcon />
        </button>
      </div>
      {customRadius ? (
        <div className="floating-inspector-radius-corners">
          {RADIUS_CORNER_FIELDS.map((field) => (
            <RadiusInput
              key={field.property}
              label={field.label}
              value={shape?.[field.key] || borderRadius}
              icon={<RadiusCornerIcon corner={field.corner} />}
              onCommit={(nextValue) => onCommitStyle(field.property, nextValue)}
            />
          ))}
        </div>
      ) : null}
    </Section>
  );
}

// ─── detectSizingMode ────────────────────────────────────────────────────────

function detectSizingMode(inlineVal) {
  if (inlineVal === 'fit-content') return 'hug';
  if (inlineVal === '100%') return 'fill';
  return 'fixed';
}

// ─── LayoutSection ───────────────────────────────────────────────────────────

function LayoutSection({ snapshot, selectedElement, onCommitStyle, onApplyLayout }) {
  const [paddingMode, setPaddingMode] = useState('combined');
  const [ratioLock, setRatioLock] = useState({ enabled: false, ratio: null });

  // Reset padding mode when element changes
  const prevElementRef = useRef(null);
  useEffect(() => {
    if (prevElementRef.current !== selectedElement) {
      prevElementRef.current = selectedElement;
      setPaddingMode('combined');
      setRatioLock({ enabled: false, ratio: null });
    }
  }, [selectedElement]);

  if (!snapshot) return null;

  const display = snapshot.layout.display;
  const isAutoLayout = display === 'flex';

  const flexDirection = snapshot.layout.flexDirection || 'row';
  const justifyContent = snapshot.layout.justifyContent || 'flex-start';
  const alignItems = snapshot.layout.alignItems || 'flex-start';
  const isHorizontalLayout = flexDirection === 'row';
  const isWrapEnabled = snapshot.layout.flexWrap === 'wrap';
  const gapRaw = snapshot.layout.gap || '0';
  const gapValue = numericCssDraft(gapRaw);

  const wComputed = snapshot.layout.computedWidth || snapshot.size[0]?.value || '';
  const hComputed = snapshot.layout.computedHeight || snapshot.size[1]?.value || '';
  const wNumber = Number.parseFloat(wComputed);
  const hNumber = Number.parseFloat(hComputed);
  const canLockRatio = Number.isFinite(wNumber) && Number.isFinite(hNumber) && wNumber > 0 && hNumber > 0;
  const wInline = snapshot.layout.inlineWidth || '';
  const hInline = snapshot.layout.inlineHeight || '';
  const wMode = detectSizingMode(wInline);
  const hMode = detectSizingMode(hInline);

  const paddingFields = snapshot.boxModel.padding;
  const paddingTop = stripPxSuffix(paddingFields.find((f) => f.key === 'paddingTop')?.value || '0');
  const paddingRight = stripPxSuffix(paddingFields.find((f) => f.key === 'paddingRight')?.value || '0');
  const paddingBottom = stripPxSuffix(paddingFields.find((f) => f.key === 'paddingBottom')?.value || '0');
  const paddingLeft = stripPxSuffix(paddingFields.find((f) => f.key === 'paddingLeft')?.value || '0');
  const paddingH = paddingLeft === paddingRight ? paddingLeft : paddingLeft;
  const paddingV = paddingTop === paddingBottom ? paddingTop : paddingTop;

  const isClipped = snapshot.shape.overflow === 'hidden';

  const SIZING_OPTIONS = ['Fixed', 'Hug', 'Fill'];

  const commitDimension = (axis, rawValue, options = {}) => {
    const draft = String(rawValue ?? '').trim();
    if (!ratioLock.enabled && options.removeOnEmpty && !draft) {
      onCommitStyle(axis === 'w' ? 'width' : 'height', '');
      return;
    }

    const nextValue = Math.max(0, Number.parseFloat(draft) || 0);
    if (ratioLock.enabled && ratioLock.ratio > 0) {
      const nextWidth = axis === 'w' ? nextValue : nextValue * ratioLock.ratio;
      const nextHeight = axis === 'h' ? nextValue : nextValue / ratioLock.ratio;
      onApplyLayout({
        type: 'set-size-pair',
        width: Math.round(nextWidth * 100) / 100,
        height: Math.round(nextHeight * 100) / 100,
      });
      return;
    }

    onApplyLayout({ type: 'set-sizing', axis, mode: 'fixed', value: nextValue });
  };

  const toggleRatioLock = () => {
    if (ratioLock.enabled) {
      setRatioLock({ enabled: false, ratio: null });
      return;
    }

    if (!canLockRatio) {
      return;
    }

    onApplyLayout({
      type: 'set-size-pair',
      width: Math.round(wNumber * 100) / 100,
      height: Math.round(hNumber * 100) / 100,
    });
    setRatioLock({ enabled: true, ratio: wNumber / hNumber });
  };

  const ratioLockButton = (
    <button
      type="button"
      className={`floating-inspector-ratio-lock${ratioLock.enabled ? ' is-active' : ''}`}
      title={ratioLock.enabled ? 'Unlock ratio' : 'Lock ratio'}
      aria-pressed={ratioLock.enabled}
      disabled={!ratioLock.enabled && !canLockRatio}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        toggleRatioLock();
      }}
    >
      <LockRatioIcon />
    </button>
  );

  function SizingSelect({ axis, mode }) {
    return (
      <div className="floating-inspector-sizing-wrap">
        <button
          type="button"
          className="floating-inspector-sizing-btn"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
          aria-label={`${axis.toUpperCase()} sizing: ${mode}`}
        >
          {mode.charAt(0).toUpperCase() + mode.slice(1)}
          <svg width="8" height="8" viewBox="0 0 8 8" fill="none" aria-hidden="true">
            <path d="M2 3L4 5L6 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <select
          className="floating-inspector-sizing-native"
          value={mode}
          aria-label={`${axis.toUpperCase()} sizing mode`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          onChange={(e) => {
            const nextMode = e.currentTarget.value;
            const computedVal = axis === 'w' ? wComputed : hComputed;
            const numericVal = Math.round(parseFloat(computedVal) || 0);
            onApplyLayout({ type: 'set-sizing', axis, mode: nextMode, value: numericVal });
          }}
        >
          {SIZING_OPTIONS.map((opt) => (
            <option key={opt} value={opt.toLowerCase()}>{opt}</option>
          ))}
        </select>
      </div>
    );
  }

  return (
    <section className="floating-inspector-section">
      <header className="floating-inspector-layout-header">
        <span>{isAutoLayout ? 'Auto layout' : 'Layout'}</span>
        <button
          type="button"
          className={`floating-inspector-layout-toggle${isAutoLayout ? ' is-active' : ''}`}
          title={isAutoLayout ? 'Disable auto layout' : 'Enable auto layout'}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onApplyLayout({ type: 'toggle', enable: !isAutoLayout });
          }}
        >
          {isAutoLayout ? <AutoLayoutOnIcon /> : <AutoLayoutOffIcon />}
        </button>
      </header>

      {isAutoLayout ? (
        <>
          {/* Mode buttons: Horizontal / Vertical */}
          <div className="floating-inspector-mode-row">
            <div className="floating-inspector-mode-group">
              <button
                type="button"
                className={`floating-inspector-mode-btn${flexDirection === 'column' ? ' is-selected' : ''}`}
                title="Vertical"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  onCommitStyle('flex-direction', 'column');
                  onCommitStyle('flex-wrap', 'nowrap');
                }}
              >
                <LayoutVerticalIcon />
              </button>
              <button
                type="button"
                className={`floating-inspector-mode-btn${isHorizontalLayout ? ' is-selected' : ''}`}
                title="Horizontal"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onCommitStyle('flex-direction', 'row')}
              >
                <LayoutHorizontalIcon />
              </button>
            </div>
            {isHorizontalLayout ? (
              <button
                type="button"
                className={`floating-inspector-wrap-toggle${isWrapEnabled ? ' is-active' : ''}`}
                title={isWrapEnabled ? 'Disable auto line change' : 'Enable auto line change'}
                aria-pressed={isWrapEnabled}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onApplyLayout({ type: 'set-wrap', enabled: !isWrapEnabled });
                }}
              >
                <AutoLineChangeIcon />
              </button>
            ) : (
              <span className="floating-inspector-wrap-toggle-placeholder" aria-hidden="true" />
            )}
          </div>

          {/* W / H row with sizing mode */}
          <div className="floating-inspector-layout-wh">
            <div className="floating-inspector-layout-size-cell">
              <span className="floating-inspector-layout-size-label">W</span>
              <MiniNumericInput
                key={`w-${wMode}`}
                value={stripPxSuffix(wComputed)}
                className={`floating-inspector-layout-size-input${wMode !== 'fixed' ? ' is-computed' : ''}`}
                onCommit={(v) => commitDimension('w', v)}
              />
              <div className="floating-inspector-sizing-trigger">
                {wMode !== 'fixed' && (
                  <span className="floating-inspector-sizing-mode-label">
                    {wMode.charAt(0).toUpperCase() + wMode.slice(1)}
                  </span>
                )}
                <svg width="8" height="8" viewBox="0 0 8 8" fill="none" aria-hidden="true">
                  <path d="M2 3L4 5L6 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <select
                  className="floating-inspector-sizing-native"
                  value={wMode}
                  aria-label="W sizing mode"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    const nextMode = e.currentTarget.value;
                    onApplyLayout({ type: 'set-sizing', axis: 'w', mode: nextMode, value: Math.round(parseFloat(wComputed) || 0) });
                  }}
                >
                  {SIZING_OPTIONS.map((opt) => (
                    <option key={opt} value={opt.toLowerCase()}>{opt}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="floating-inspector-layout-size-cell">
              <span className="floating-inspector-layout-size-label">H</span>
              <MiniNumericInput
                key={`h-${hMode}`}
                value={stripPxSuffix(hComputed)}
                className={`floating-inspector-layout-size-input${hMode !== 'fixed' ? ' is-computed' : ''}`}
                onCommit={(v) => commitDimension('h', v)}
              />
              <div className="floating-inspector-sizing-trigger">
                {hMode !== 'fixed' && (
                  <span className="floating-inspector-sizing-mode-label">
                    {hMode.charAt(0).toUpperCase() + hMode.slice(1)}
                  </span>
                )}
                <svg width="8" height="8" viewBox="0 0 8 8" fill="none" aria-hidden="true">
                  <path d="M2 3L4 5L6 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <select
                  className="floating-inspector-sizing-native"
                  value={hMode}
                  aria-label="H sizing mode"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    const nextMode = e.currentTarget.value;
                    onApplyLayout({ type: 'set-sizing', axis: 'h', mode: nextMode, value: Math.round(parseFloat(hComputed) || 0) });
                  }}
                >
                  {SIZING_OPTIONS.map((opt) => (
                    <option key={opt} value={opt.toLowerCase()}>{opt}</option>
                  ))}
                </select>
              </div>
            </div>
            {ratioLockButton}
          </div>

          {/* Alignment + Gap row */}
          <div className="floating-inspector-align-gap-row">
            <AlignmentGrid
              alignItems={alignItems}
              justifyContent={justifyContent}
              flexDirection={flexDirection}
              onCommit={(ai, jc) => onApplyLayout({ type: 'set-alignment', alignItems: ai, justifyContent: jc })}
            />
            <div className="floating-inspector-gap-col">
              <div className="floating-inspector-gap-field">
                <span className={`floating-inspector-gap-icon${isHorizontalLayout ? ' is-horizontal' : ''}`} aria-hidden="true"><GapIcon /></span>
                <MiniNumericInput
                  value={gapValue}
                  className="floating-inspector-gap-input"
                  onCommit={(v) => onCommitStyle('gap', `${numericCssDraft(v)}px`)}
                />
              </div>
            </div>
            <span className="floating-inspector-align-gap-placeholder" aria-hidden="true" />
          </div>

          {/* Padding row */}
          {paddingMode === 'combined' ? (
            <div className="floating-inspector-padding-combined-row">
              <div className="floating-inspector-padding-field">
                <span className="floating-inspector-padding-icon" aria-hidden="true"><PaddingHIcon /></span>
                <MiniNumericInput
                  value={paddingH}
                  className="floating-inspector-padding-input"
                  onCommit={(v) => {
                    const val = v ? `${v}px` : '0px';
                    onCommitStyle('padding-left', val);
                    onCommitStyle('padding-right', val);
                  }}
                />
              </div>
              <div className="floating-inspector-padding-field">
                <span className="floating-inspector-padding-icon" aria-hidden="true"><PaddingVIcon /></span>
                <MiniNumericInput
                  value={paddingV}
                  className="floating-inspector-padding-input"
                  onCommit={(v) => {
                    const val = v ? `${v}px` : '0px';
                    onCommitStyle('padding-top', val);
                    onCommitStyle('padding-bottom', val);
                  }}
                />
              </div>
              <button
                type="button"
                className="floating-inspector-padding-toggle-btn"
                title="Individual padding"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setPaddingMode('individual')}
              >
                <PaddingIndividualIcon />
              </button>
            </div>
          ) : (
            <div className="floating-inspector-padding-individual-row">
              <div className="floating-inspector-padding-individual">
                {[
                  { key: 'padding-top', icon: <PaddingSideIcon rotation={90} />, value: paddingTop },
                  { key: 'padding-right', icon: <PaddingSideIcon />, value: paddingRight },
                  { key: 'padding-bottom', icon: <PaddingSideIcon rotation={-90} />, value: paddingBottom },
                  { key: 'padding-left', icon: <PaddingSideIcon rotation={180} />, value: paddingLeft },
                ].map((item) => (
                  <div key={item.key} className="floating-inspector-padding-indiv-row">
                    <span className="floating-inspector-padding-indiv-icon" aria-hidden="true">{item.icon}</span>
                    <MiniNumericInput
                      value={item.value}
                      className="floating-inspector-padding-indiv-input"
                      onCommit={(v) => onCommitStyle(item.key, v ? `${v}px` : '0px')}
                    />
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="floating-inspector-padding-toggle-btn is-active"
                title="Combined padding"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setPaddingMode('combined')}
              >
                <PaddingIndividualIcon />
              </button>
            </div>
          )}

          {/* Clip content */}
          <label className="floating-inspector-clip-row">
            <input
              type="checkbox"
              checked={isClipped}
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) => onCommitStyle('overflow', e.currentTarget.checked ? 'hidden' : 'visible')}
            />
            Clip content
          </label>
        </>
      ) : (
        /* No auto layout: just W and H */
        <div className="floating-inspector-layout-wh">
          <div className="floating-inspector-layout-size-cell">
            <span className="floating-inspector-layout-size-label">W</span>
            <MiniNumericInput
              value={stripPxSuffix(wComputed)}
              className="floating-inspector-layout-size-input"
              onCommit={(v) => commitDimension('w', v, { removeOnEmpty: true })}
            />
          </div>
          <div className="floating-inspector-layout-size-cell">
            <span className="floating-inspector-layout-size-label">H</span>
            <MiniNumericInput
              value={stripPxSuffix(hComputed)}
              className="floating-inspector-layout-size-input"
              onCommit={(v) => commitDimension('h', v, { removeOnEmpty: true })}
            />
          </div>
          {ratioLockButton}
        </div>
      )}
    </section>
  );
}

export function Panel({ snapshot, selectedElement, options, animationState = "entered", forcedPosition = null, onPositionChange, onCommitStyle, onApplyFill, onApplyStroke, onApplyEffects, onApplyLayout, onCopySuccess, onClose }) {
  const panelRef = useRef(null);
  const dragRef = useRef(null);
  const [position, setPosition] = useState({ left: 24, top: 24 });
  const [manualPosition, setManualPosition] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [activeTab, setActiveTab] = useState("info");
  const [codeFormat, setCodeFormat] = useState("css");

  useEffect(() => {
    setManualPosition(null);
  }, [selectedElement]);

  useEffect(() => {
    if (typeof onPositionChange === "function") {
      onPositionChange(position);
    }
  }, [onPositionChange, position]);

  useEffect(() => {
    if (!(selectedElement instanceof Element) || !selectedElement.isConnected) {
      return;
    }

    if (manualPosition) {
      return;
    }

    const updatePosition = () => {
      const rect = selectedElement.getBoundingClientRect();
      const panelRect = panelRef.current?.getBoundingClientRect();
      const panelWidth = panelRect?.width || 240;
      const panelHeight = panelRect?.height || 420;
      const rightCandidate = rect.right + 12;
      const leftCandidate = rect.left - panelWidth - 12;
      const nextLeft =
        rightCandidate + panelWidth <= window.innerWidth - 12
          ? rightCandidate
          : clamp(leftCandidate, 12, Math.max(12, window.innerWidth - panelWidth - 12));
      const nextTop = clamp(rect.top, 12, Math.max(12, window.innerHeight - panelHeight - 12));

      setPosition({
        left: nextLeft,
        top: nextTop,
      });
    };

    updatePosition();
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition, true);

    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition, true);
    };
  }, [manualPosition, selectedElement, snapshot]);

  useEffect(() => {
    const onPointerMove = (event) => {
      const dragState = dragRef.current;
      if (!dragState || event.pointerId !== dragState.pointerId) {
        return;
      }

      if (event.cancelable) {
        event.preventDefault();
      }

      const panelRect = panelRef.current?.getBoundingClientRect();
      const panelWidth = panelRect?.width || 240;
      const panelHeight = panelRect?.height || 420;
      const nextLeft = clamp(
        event.clientX - dragState.offsetX,
        12,
        Math.max(12, window.innerWidth - panelWidth - 12),
      );
      const nextTop = clamp(
        event.clientY - dragState.offsetY,
        12,
        Math.max(12, window.innerHeight - panelHeight - 12),
      );

      const nextPosition = { left: nextLeft, top: nextTop };
      setPosition(nextPosition);
      setManualPosition(nextPosition);
      setIsDragging(true);
    };

    const onPointerUp = (event) => {
      const dragState = dragRef.current;
      if (!dragState || event.pointerId !== dragState.pointerId) {
        return;
      }

      dragRef.current = null;
      setIsDragging(false);
    };

    window.addEventListener("pointermove", onPointerMove, true);
    window.addEventListener("pointerup", onPointerUp, true);
    window.addEventListener("pointercancel", onPointerUp, true);

    return () => {
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("pointercancel", onPointerUp, true);
    };
  }, []);

  const showFlexControls = useMemo(
    () => snapshot?.layout.display === "flex",
    [snapshot?.layout.display],
  );
  const showAlignedControls = useMemo(
    () => snapshot?.layout.display === "flex" || snapshot?.layout.display === "grid",
    [snapshot?.layout.display],
  );
  const showTypography = useMemo(
    () => Boolean(snapshot?.typography) && shouldShowTypography(snapshot.typography.fontFamily),
    [snapshot?.typography],
  );
  const codeSections = useMemo(
    () => formatCodeSections(
      buildCodeSections(snapshot, { showTypography, showFlexControls, showAlignedControls }),
      codeFormat,
    ),
    [codeFormat, showAlignedControls, showFlexControls, showTypography, snapshot],
  );

  if (!snapshot) {
    return null;
  }

  const startDrag = (event) => {
    if (event.button !== 0) {
      return;
    }

    if (event.target instanceof Element && event.target.closest("button, input, select, label")) {
      return;
    }

    const panelRect = panelRef.current?.getBoundingClientRect();
    if (!panelRect) {
      return;
    }

    dragRef.current = {
      pointerId: event.pointerId,
      offsetX: event.clientX - panelRect.left,
      offsetY: event.clientY - panelRect.top,
    };
  };

  const commitRelativePosition = (property, nextValue) => {
    if (snapshot.position.position === "static") {
      onCommitStyle("position", "relative");
    }
    onCommitStyle(property, nextValue);
  };

  const positionSection = (
    <Section title="Position">
      <div className="floating-inspector-two-col">
        <TextField
          label="X"
          value={snapshot.position.x}
          hideLabel
          hidePx
          numeric
          startAdornment={<span>X</span>}
          onCommit={(nextValue) => commitRelativePosition("left", nextValue)}
        />
        <TextField
          label="Y"
          value={snapshot.position.y}
          hideLabel
          hidePx
          numeric
          startAdornment={<span>Y</span>}
          onCommit={(nextValue) => commitRelativePosition("top", nextValue)}
        />
      </div>
    </Section>
  );

  const effectivePosition = forcedPosition || position;

  return (
    <aside
      ref={panelRef}
      className={`floating-inspector-panel floating-inspector-popup-anim is-${animationState}${isDragging ? " is-dragging" : ""}`}
      style={{
        left: `${effectivePosition.left}px`,
        top: `${effectivePosition.top}px`,
      }}
    >
      <div className="floating-inspector-panel-header" onPointerDown={startDrag}>
        <div className="floating-inspector-panel-tabs" role="tablist" aria-label={`${formatTitleLabel(snapshot.tagName)} inspector view`}>
          {[
            { value: "info", label: "Design" },
            { value: "code", label: "Code" },
          ].map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.value}
              className={`floating-inspector-panel-tab${activeTab === tab.value ? " is-active" : ""}`}
              onClick={() => setActiveTab(tab.value)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {activeTab === "code" ? (
          <label className="floating-inspector-code-format">
            <span>Code format</span>
            <select
              value={codeFormat}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => event.stopPropagation()}
              onChange={(event) => setCodeFormat(event.currentTarget.value)}
            >
              {CODE_FORMAT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <button type="button" className="floating-inspector-panel-close" onClick={onClose} aria-label="Close">
          <CloseIcon />
        </button>
      </div>
      <div className="floating-inspector-panel-scroll">
        {activeTab === "info" ? (
          <>

        {positionSection}

        <LayoutSection
          snapshot={snapshot}
          selectedElement={selectedElement}
          onCommitStyle={onCommitStyle}
          onApplyLayout={onApplyLayout}
        />

        {showTypography ? (
          <Section title="Typography">
            <SelectField
              label="Font"
              value={snapshot.typography.fontFamily}
              options={options.fontFamily}
              hideLabel
              onChange={(v) => onCommitStyle("font-family", v)}
            />
            <div className="floating-inspector-two-col">
              <SelectField
                label="Weight"
                value={snapshot.typography.fontWeight}
                options={options.fontWeight}
                hideLabel
                onChange={(v) => onCommitStyle("font-weight", normalizeFontWeight(v))}
              />
              <TextField
                label="Size"
                value={snapshot.typography.fontSize}
                hideLabel
                hidePx
                numeric
                onCommit={(v) => onCommitStyle("font-size", v)}
              />
              <TextField
                label="Line H"
                value={snapshot.typography.lineHeight}
                hideLabel
                numeric
                step={0.01}
                precision={2}
                allowNegative={false}
                normalizeValue={normalizeDecimalInput}
                placeholder="Auto"
                startAdornment={<LineHeightIcon />}
                onCommit={(v) => onCommitStyle("line-height", v)}
              />
              <TextField
                label="Letter spacing"
                value={snapshot.typography.letterSpacing}
                hideLabel
                hidePx
                numeric
                startAdornment={<LetterSpacingIcon />}
                onCommit={(v) => onCommitStyle("letter-spacing", v)}
              />
            </div>
            <AlignToggleGroup
              textAlign={snapshot.typography.textAlign}
              verticalAlign={snapshot.typography.verticalAlign}
              direction={snapshot.typography.direction}
              onTextAlignChange={(v) => onCommitStyle("text-align", v)}
              onVerticalAlignChange={(v) => onCommitStyle("vertical-align", v)}
            />
            <ColorField
              label="Color"
              value={snapshot.typography.color}
              hideLabel
              onCommit={(v) => onCommitStyle("color", v)}
            />
          </Section>
        ) : null}

        <RadiusSection
          shape={snapshot.shape}
          selectedElement={selectedElement}
          onCommitStyle={onCommitStyle}
        />

        <FillSection
          background={snapshot.fill.background}
          backgroundColor={snapshot.fill.backgroundColor}
          selectedElement={selectedElement}
          onApplyFill={onApplyFill}
        />

        <StrokeSection
          stroke={snapshot.stroke}
          selectedElement={selectedElement}
          onApplyStroke={onApplyStroke}
        />

        <EffectsSection
          effects={snapshot.effects}
          panelRef={panelRef}
          selectedElement={selectedElement}
          onApplyEffects={onApplyEffects}
        />
          </>
        ) : (
          <CodeTab key={codeFormat} sections={codeSections} onCopySuccess={onCopySuccess} />
        )}
      </div>
    </aside>
  );
}
