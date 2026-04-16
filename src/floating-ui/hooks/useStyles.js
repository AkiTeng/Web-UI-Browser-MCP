import { useCallback, useMemo, useState } from "preact/hooks";

const NUMERIC_STYLE_PROPS = new Set([
  "width",
  "height",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "gap",
  "top",
  "right",
  "bottom",
  "left",
  "border-radius",
  "border-top-left-radius",
  "border-top-right-radius",
  "border-bottom-right-radius",
  "border-bottom-left-radius",
  "font-size",
  "letter-spacing",
]);

const UNITLESS_PROPS = new Set(["z-index", "opacity", "font-weight", "line-height"]);
const TYPOGRAPHY_STYLE_PROPS = new Set([
  "font-family",
  "font-size",
  "font-weight",
  "line-height",
  "letter-spacing",
  "text-align",
  "vertical-align",
  "color",
]);

const FIELD_DEFS = {
  size: [
    { key: "width", label: "W", property: "width" },
    { key: "height", label: "H", property: "height" },
  ],
  margin: [
    { key: "marginTop", label: "T", property: "margin-top" },
    { key: "marginRight", label: "R", property: "margin-right" },
    { key: "marginBottom", label: "B", property: "margin-bottom" },
    { key: "marginLeft", label: "L", property: "margin-left" },
  ],
  padding: [
    { key: "paddingTop", label: "T", property: "padding-top" },
    { key: "paddingRight", label: "R", property: "padding-right" },
    { key: "paddingBottom", label: "B", property: "padding-bottom" },
    { key: "paddingLeft", label: "L", property: "padding-left" },
  ],
  border: [
    { key: "borderTopWidth", label: "T", property: "border-top-width" },
    { key: "borderRightWidth", label: "R", property: "border-right-width" },
    { key: "borderBottomWidth", label: "B", property: "border-bottom-width" },
    { key: "borderLeftWidth", label: "L", property: "border-left-width" },
  ],
};

const DISPLAY_OPTIONS = ["block", "inline", "inline-block", "flex", "grid", "none"];
const FLEX_DIRECTION_OPTIONS = ["row", "column", "row-reverse", "column-reverse"];
const JUSTIFY_OPTIONS = [
  "flex-start",
  "center",
  "flex-end",
  "space-between",
  "space-around",
  "space-evenly",
];
const ALIGN_OPTIONS = ["stretch", "flex-start", "center", "flex-end", "baseline"];
const WRAP_OPTIONS = ["nowrap", "wrap", "wrap-reverse"];
const POSITION_OPTIONS = ["static", "relative", "absolute", "fixed", "sticky"];
const OVERFLOW_OPTIONS = ["visible", "hidden", "clip", "scroll", "auto"];
const STROKE_SIDE_KEYS = ["top", "right", "bottom", "left"];
const STROKE_LAYERS_VAR = "--webui-stroke-layers";
const STROKE_BOX_SHADOW_VAR = "--webui-stroke-box-shadow";
const EFFECTS_BOX_SHADOW_VAR = "--webui-effects-box-shadow";
const EFFECTS_LAYERS_VAR = "--webui-effects-layers";
const EFFECTS_FILTER_BASE_VAR = "--webui-effects-filter-base";
const EFFECTS_BACKDROP_FILTER_BASE_VAR = "--webui-effects-backdrop-filter-base";
const APPLE_SYSTEM_STACK_TOKENS = [
  "ui-sans-serif",
  "-apple-system",
  "system-ui",
  "segoe ui",
  "helvetica",
  "arial",
  "sans-serif",
];
const APPLE_SYSTEM_OPTIONAL_TOKENS = [
  "apple color emoji",
  "segoe ui emoji",
  "segoe ui symbol",
];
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
const APPLE_SYSTEM_FONT_STACK = 'ui-sans-serif, -apple-system, "system-ui", "Segoe UI", Helvetica, "Apple Color Emoji", Arial, "sans-serif", "Segoe UI Emoji", "Segoe UI Symbol"';
const COMMON_LOCAL_FONT_OPTIONS = [
  { label: "Apple system", value: APPLE_SYSTEM_FONT_STACK },
  { label: "SF Pro Text", value: '"SF Pro Text", "Segoe UI", sans-serif' },
  { label: "Inter", value: "Inter, sans-serif" },
  { label: "Helvetica", value: "Helvetica, Arial, sans-serif" },
  { label: "Arial", value: "Arial, sans-serif" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Times New Roman", value: '"Times New Roman", serif' },
  { label: "Menlo", value: 'Menlo, Monaco, "Courier New", monospace' },
  { label: "Monaco", value: 'Monaco, "Courier New", monospace' },
  { label: "PingFang SC", value: '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif' },
  { label: "Hiragino Sans GB", value: '"Hiragino Sans GB", "PingFang SC", sans-serif' },
  { label: "Microsoft YaHei", value: '"Microsoft YaHei", sans-serif' },
  { label: "Segoe UI", value: '"Segoe UI", Arial, sans-serif' },
];
const FONT_WEIGHT_LABELS = new Map([
  [100, "Thin"],
  [200, "Extra light"],
  [300, "Light"],
  [400, "Regular"],
  [500, "Medium"],
  [600, "Semibold"],
  [700, "Bold"],
  [800, "Extra bold"],
  [900, "Black"],
]);
const FALLBACK_FONT_WEIGHTS = [400, 500, 600, 700];

function readValue(style, inlineStyle, property) {
  return inlineStyle.getPropertyValue(property) || style.getPropertyValue(property) || "";
}

function formatGeometryNumber(value) {
  if (!Number.isFinite(value)) {
    return "0";
  }

  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

function parseFontFamilies(value) {
  return String(value ?? "")
    .split(",")
    .map((family) => family.trim().replace(/^['"]|['"]$/g, ""))
    .filter(Boolean);
}

function buildSelector(element) {
  if (!(element instanceof Element)) {
    return "";
  }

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
      const siblings = Array.from(parent.children).filter((child) => child.tagName === current.tagName);
      if (siblings.length > 1) {
        part += `:nth-of-type(${siblings.indexOf(current) + 1})`;
      }
    }

    parts.unshift(part);
    current = current.parentElement;
  }

  return parts.join(" > ");
}

function normalizeInputValue(property, rawValue) {
  const value = String(rawValue ?? "").trim();
  if (!value) {
    return "";
  }

  if (value === "auto") {
    return value;
  }

  if (UNITLESS_PROPS.has(property)) {
    return value;
  }

  if (NUMERIC_STYLE_PROPS.has(property) && /^-?\d+(\.\d+)?$/.test(value)) {
    return `${value}px`;
  }

  return value;
}

function normalizeShadowValue(value) {
  const normalized = String(value ?? "").trim();
  if (!normalized || normalized.toLowerCase() === "none") {
    return "";
  }
  return normalized;
}

function normalizeFilterValue(value) {
  const normalized = String(value ?? "").trim();
  if (!normalized || normalized.toLowerCase() === "none") {
    return "";
  }
  return normalized;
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

function parseFilterFunctions(value) {
  return normalizeFilterValue(value).match(/[a-z-]+\([^)]*\)/gi) || [];
}

function stripBlurFunctions(value) {
  return parseFilterFunctions(value)
    .filter((entry) => !/^blur\(/i.test(entry))
    .join(" ");
}

function extractBlurRadius(value) {
  const blurFunction = parseFilterFunctions(value).find((entry) => /^blur\(/i.test(entry));
  if (!blurFunction) {
    return 0;
  }

  const match = blurFunction.match(/blur\((-?\d+(?:\.\d+)?)px\)/i);
  if (!match) {
    return 0;
  }

  return Math.max(0, Math.round(Number(match[1]) || 0));
}

function combineFilterValue(baseValue, blurRadius) {
  const parts = [];
  const normalizedBase = normalizeFilterValue(baseValue);
  if (normalizedBase) {
    parts.push(normalizedBase);
  }
  if (blurRadius > 0) {
    parts.push(`blur(${blurRadius}px)`);
  }

  return parts.join(" ");
}

function sanitizeEffectsLayers(layers) {
  if (!Array.isArray(layers)) {
    return [];
  }

  return layers
    .map((layer, index) => {
      const hex = String(layer?.hex ?? "#000000").trim() || "#000000";
      const alpha = Math.max(0, Math.min(100, Math.round(Number(layer?.alpha ?? 100) || 0)));
      return {
      id: layer?.id || `effects-layer-${index}`,
      type: ["drop-shadow", "inner-shadow", "layer-blur", "background-blur"].includes(layer?.type)
        ? layer.type
        : "drop-shadow",
      visible: layer?.visible !== false,
      hex,
      alpha,
      x: Math.round(Number(layer?.x ?? 0) || 0),
      y: Math.round(Number(layer?.y ?? 0) || 0),
      blur: Math.max(0, Math.round(Number(layer?.blur ?? 0) || 0)),
      spread: Math.round(Number(layer?.spread ?? 0) || 0),
      value: alpha >= 100 ? hex : (() => {
        const probe = document.createElement("div");
        probe.style.color = hex;
        document.documentElement.appendChild(probe);
        const computed = getComputedStyle(probe).color;
        probe.remove();
        const match = computed.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
        if (!match) {
          return hex;
        }
        const opacity = (alpha / 100).toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
        return `rgba(${match[1]}, ${match[2]}, ${match[3]}, ${opacity})`;
      })(),
      };
    });
}

function effectLayerToShadowValue(layer) {
  return `${layer.type === "inner-shadow" ? "inset " : ""}${layer.x}px ${layer.y}px ${layer.blur}px ${layer.spread}px ${layer.value}`;
}

function buildEffectsStyleState(layers) {
  const normalizedLayers = sanitizeEffectsLayers(layers).filter((layer) => layer.visible);
  const shadowParts = normalizedLayers
    .filter((layer) => layer.type === "drop-shadow" || layer.type === "inner-shadow")
    .map(effectLayerToShadowValue);
  const filterBlur = normalizedLayers
    .filter((layer) => layer.type === "layer-blur")
    .reduce((max, layer) => Math.max(max, layer.blur), 0);
  const backdropBlur = normalizedLayers
    .filter((layer) => layer.type === "background-blur")
    .reduce((max, layer) => Math.max(max, layer.blur), 0);

  return {
    boxShadow: shadowParts.join(", "),
    filterBlur,
    backdropBlur,
  };
}

function parseStrokeSize(value, fallback = 0) {
  const numeric = Number.parseInt(String(value ?? "").trim(), 10);
  if (!Number.isFinite(numeric)) {
    return fallback;
  }
  return Math.max(0, numeric);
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

function sanitizeStrokeLayers(layers) {
  if (!Array.isArray(layers)) {
    return [];
  }

  return layers.map((layer) => ({
    value: String(layer?.value ?? "").trim() || "#000000",
    visible: layer?.visible !== false,
    position: ["center", "inside", "outside"].includes(layer?.position) ? layer.position : "center",
    sidesMode: ["all", "top", "bottom", "left", "right", "custom"].includes(layer?.sidesMode) ? layer.sidesMode : "all",
    width: parseStrokeSize(layer?.width, 1),
    customWidths: {
      top: parseStrokeSize(layer?.customWidths?.top, 0),
      right: parseStrokeSize(layer?.customWidths?.right, 0),
      bottom: parseStrokeSize(layer?.customWidths?.bottom, 0),
      left: parseStrokeSize(layer?.customWidths?.left, 0),
    },
  }));
}

function clearStrokeBorderProperties(style) {
  style.removeProperty("border");
  for (const side of STROKE_SIDE_KEYS) {
    style.removeProperty(`border-${side}`);
    style.removeProperty(`border-${side}-width`);
    style.removeProperty(`border-${side}-style`);
    style.removeProperty(`border-${side}-color`);
  }
}

function recomputeCombinedBoxShadow(element) {
  const effectShadow = normalizeShadowValue(element.style.getPropertyValue(EFFECTS_BOX_SHADOW_VAR));
  const strokeShadow = normalizeShadowValue(element.style.getPropertyValue(STROKE_BOX_SHADOW_VAR));
  const combined = [effectShadow, strokeShadow].filter(Boolean).join(", ");

  if (combined) {
    element.style.setProperty("box-shadow", combined);
    return;
  }

  element.style.removeProperty("box-shadow");
}

function ensureEffectBoxShadowStored(element) {
  const storedEffectShadow = normalizeShadowValue(element.style.getPropertyValue(EFFECTS_BOX_SHADOW_VAR));
  if (storedEffectShadow) {
    return;
  }

  const currentStrokeShadow = normalizeShadowValue(element.style.getPropertyValue(STROKE_BOX_SHADOW_VAR));
  const hasStrokeState = Boolean(currentStrokeShadow || element.style.getPropertyValue(STROKE_LAYERS_VAR).trim());
  if (hasStrokeState) {
    return;
  }

  const currentShadow = normalizeShadowValue(getComputedStyle(element).getPropertyValue("box-shadow"));
  if (!currentShadow) {
    return;
  }

  element.style.setProperty(EFFECTS_BOX_SHADOW_VAR, currentShadow);
}

function ensureEffectFilterBaseStored(element) {
  const storedBase = normalizeFilterValue(element.style.getPropertyValue(EFFECTS_FILTER_BASE_VAR));
  if (storedBase) {
    return;
  }

  const currentFilter = normalizeFilterValue(getComputedStyle(element).getPropertyValue("filter"));
  const baseFilter = stripBlurFunctions(currentFilter);
  if (baseFilter) {
    element.style.setProperty(EFFECTS_FILTER_BASE_VAR, baseFilter);
  }
}

function ensureEffectBackdropFilterBaseStored(element) {
  const storedBase = normalizeFilterValue(element.style.getPropertyValue(EFFECTS_BACKDROP_FILTER_BASE_VAR));
  if (storedBase) {
    return;
  }

  const computedStyle = getComputedStyle(element);
  const currentBackdropFilter = normalizeFilterValue(
    computedStyle.getPropertyValue("backdrop-filter") || computedStyle.getPropertyValue("-webkit-backdrop-filter"),
  );
  const baseBackdropFilter = stripBlurFunctions(currentBackdropFilter);
  if (baseBackdropFilter) {
    element.style.setProperty(EFFECTS_BACKDROP_FILTER_BASE_VAR, baseBackdropFilter);
  }
}

function buildStrokeStyleState(layers) {
  const shadowParts = [];
  let insideSpread = 0;
  let outsideSpread = 0;

  for (const layer of sanitizeStrokeLayers(layers).filter((entry) => entry.visible)) {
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

  return {
    boxShadow: shadowParts.join(", "),
  };
}

function readEffectsBoxShadowValue(computedStyle, inlineStyle) {
  const storedEffectShadow = normalizeShadowValue(inlineStyle.getPropertyValue(EFFECTS_BOX_SHADOW_VAR));
  if (storedEffectShadow) {
    return storedEffectShadow;
  }

  const currentShadow = normalizeShadowValue(readValue(computedStyle, inlineStyle, "box-shadow"));
  const storedStrokeShadow = normalizeShadowValue(inlineStyle.getPropertyValue(STROKE_BOX_SHADOW_VAR));
  if (storedStrokeShadow && currentShadow === storedStrokeShadow) {
    return "";
  }

  return currentShadow;
}

function readBackdropFilterValue(computedStyle, inlineStyle) {
  return (
    inlineStyle.getPropertyValue("backdrop-filter")
    || inlineStyle.getPropertyValue("-webkit-backdrop-filter")
    || computedStyle.getPropertyValue("backdrop-filter")
    || computedStyle.getPropertyValue("-webkit-backdrop-filter")
    || ""
  );
}

function parseStoredEffectsLayers(layersData) {
  const raw = String(layersData ?? "").trim();
  if (!raw) {
    return null;
  }

  try {
    return sanitizeEffectsLayers(JSON.parse(raw));
  } catch {
    return null;
  }
}

function parseEffectsFromBoxShadow(boxShadow) {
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
    const colorValue = (isColorFirst ? match[2] : match[6]).trim();
    const xValue = isColorFirst ? match[3] : match[2];
    const yValue = isColorFirst ? match[4] : match[3];
    const blurValue = isColorFirst ? match[5] : match[4];
    const spreadValue = isColorFirst ? match[6] : match[5];
    const probe = document.createElement("div");
    probe.style.color = colorValue;
    document.documentElement.appendChild(probe);
    const computed = getComputedStyle(probe).color;
    probe.remove();
    const colorMatch = computed.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?/i);
    if (!colorMatch) {
      return [];
    }

    const toHex = (channel) => Number(channel).toString(16).padStart(2, "0");
    const alpha = colorMatch[4] == null ? 100 : Math.round(Number(colorMatch[4]) * 100);
    parsed.push({
      type: match[1] ? "inner-shadow" : "drop-shadow",
      visible: true,
      hex: `#${toHex(colorMatch[1])}${toHex(colorMatch[2])}${toHex(colorMatch[3])}`.toUpperCase(),
      alpha,
      x: Math.round(Number(xValue) || 0),
      y: Math.round(Number(yValue) || 0),
      blur: Math.max(0, Math.round(Number(blurValue) || 0)),
      spread: Math.round(Number(spreadValue ?? 0) || 0),
    });
  }

  return sanitizeEffectsLayers(parsed);
}

function initEffectsLayersFromSnapshot(effects) {
  const storedLayers = parseStoredEffectsLayers(effects?.layersData || effects?.[EFFECTS_LAYERS_VAR]);
  if (storedLayers) {
    return storedLayers;
  }

  const layers = [];
  const shadowLayers = parseEffectsFromBoxShadow(effects?.boxShadow);
  if (shadowLayers.length) {
    layers.push(...shadowLayers);
  }

  const filterBlur = extractBlurRadius(effects?.filter);
  if (filterBlur > 0) {
    layers.push({ type: "layer-blur", visible: true, blur: filterBlur });
  }

  const backdropBlur = extractBlurRadius(effects?.backdropFilter || effects?.webkitBackdropFilter);
  if (backdropBlur > 0) {
    layers.push({ type: "background-blur", visible: true, blur: backdropBlur });
  }

  return sanitizeEffectsLayers(layers);
}

function toFloat(value) {
  const match = String(value ?? "").trim().match(/^-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : null;
}

function formatLineHeightValue(computedStyle, inlineStyle) {
  const inlineValue = inlineStyle.getPropertyValue("line-height").trim();
  if (inlineValue && inlineValue !== "normal") {
    return inlineValue;
  }

  const computedValue = computedStyle.getPropertyValue("line-height") || "";
  if (!computedValue || computedValue === "normal") {
    return "";
  }

  const fontSize = toFloat(computedStyle.getPropertyValue("font-size"));
  const lineHeight = toFloat(computedValue);
  if (!fontSize || !lineHeight) {
    return computedValue;
  }

  return (lineHeight / fontSize).toFixed(2);
}

function formatLetterSpacingValue(computedStyle, inlineStyle) {
  const inlineValue = inlineStyle.getPropertyValue("letter-spacing");
  if (inlineValue) {
    return inlineValue === "normal" ? "0" : inlineValue;
  }

  const computedValue = computedStyle.getPropertyValue("letter-spacing") || "";
  return computedValue === "normal" ? "0" : computedValue;
}

function formatFontFamilyLabel(value) {
  const families = parseFontFamilies(value).map((family) => family.toLowerCase());
  if (!families.length) {
    return "";
  }

  const hasAllAppleSystemTokens = APPLE_SYSTEM_STACK_TOKENS.every(
    (token) => families.includes(token),
  );
  const hasOptionalSystemToken = APPLE_SYSTEM_OPTIONAL_TOKENS.some(
    (token) => families.includes(token),
  );

  if (hasAllAppleSystemTokens && hasOptionalSystemToken) {
    return "Apple system";
  }

  return value;
}

function buildFontFamilyOptions(currentFontFamily) {
  const options = [];
  const seenValues = new Set();

  const pushOption = (label, value) => {
    if (!value || seenValues.has(value)) {
      return;
    }

    seenValues.add(value);
    options.push({ label, value });
  };

  if (currentFontFamily) {
    pushOption(formatFontFamilyLabel(currentFontFamily), currentFontFamily);
  }

  for (const option of COMMON_LOCAL_FONT_OPTIONS) {
    pushOption(option.label, option.value);
  }

  return options;
}

function normalizeFontWeightValue(value) {
  const match = String(value ?? "").trim().match(/^\d+(\.\d+)?$/);
  if (!match) {
    return String(value ?? "").trim();
  }

  const rounded = Math.round(Number(match[0]) / 100) * 100;
  return String(Math.max(100, Math.min(900, rounded)));
}

function parseFontWeightCandidates(value) {
  const normalized = String(value ?? "").trim();
  if (!normalized || normalized === "normal") {
    return [400];
  }
  if (normalized === "bold") {
    return [700];
  }

  const rangeMatch = normalized.match(/^(\d+)\s+(\d+)$/);
  if (rangeMatch) {
    const min = Number(rangeMatch[1]);
    const max = Number(rangeMatch[2]);
    return Array.from(FONT_WEIGHT_LABELS.keys()).filter((weight) => weight >= min && weight <= max);
  }

  const numericMatch = normalized.match(/^\d+(\.\d+)?$/);
  if (numericMatch) {
    return [Number(normalizeFontWeightValue(normalized))];
  }

  return [];
}

function buildFontWeightOptions(currentFontFamily, currentFontWeight) {
  const familyNames = parseFontFamilies(currentFontFamily)
    .map((family) => family.toLowerCase())
    .filter((family) => !GENERIC_FONT_FAMILIES.has(family));
  const collectedWeights = new Set();

  if (typeof document !== "undefined" && document.fonts?.forEach) {
    document.fonts.forEach((fontFace) => {
      const family = String(fontFace.family ?? "").trim().replace(/^['"]|['"]$/g, "").toLowerCase();
      if (!familyNames.includes(family)) {
        return;
      }

      for (const weight of parseFontWeightCandidates(fontFace.weight)) {
        collectedWeights.add(weight);
      }
    });
  }

  if (!collectedWeights.size) {
    for (const weight of FALLBACK_FONT_WEIGHTS) {
      collectedWeights.add(weight);
    }
  }

  const currentWeight = Number(normalizeFontWeightValue(currentFontWeight));
  if (Number.isFinite(currentWeight)) {
    collectedWeights.add(currentWeight);
  }

  return Array.from(collectedWeights)
    .sort((left, right) => left - right)
    .map((weight) => ({
      label: FONT_WEIGHT_LABELS.get(weight) || String(weight),
      value: String(weight),
    }));
}

function hasDirectTextContent(element) {
  return Array.from(element.childNodes).some(
    (node) => node.nodeType === Node.TEXT_NODE && node.textContent && node.textContent.trim(),
  );
}

function collectTypographyTargets(element) {
  if (!(element instanceof Element) || !element.isConnected) {
    return [];
  }

  const targets = [];

  const visit = (current) => {
    if (hasDirectTextContent(current)) {
      targets.push(current);
    }

    for (const child of current.children) {
      visit(child);
    }
  };

  visit(element);
  return targets;
}

function readTypographyValues(computedStyle, inlineStyle) {
  const fontFamily = readValue(computedStyle, inlineStyle, "font-family");
  return {
    fontFamily,
    fontFamilyLabel: formatFontFamilyLabel(fontFamily),
    fontSize: readValue(computedStyle, inlineStyle, "font-size"),
    fontWeight: readValue(computedStyle, inlineStyle, "font-weight"),
    lineHeight: formatLineHeightValue(computedStyle, inlineStyle),
    letterSpacing: formatLetterSpacingValue(computedStyle, inlineStyle),
    textAlign: readValue(computedStyle, inlineStyle, "text-align"),
    verticalAlign: readValue(computedStyle, inlineStyle, "vertical-align"),
    direction: readValue(computedStyle, inlineStyle, "direction"),
    color: readValue(computedStyle, inlineStyle, "color"),
  };
}

function buildTypographySnapshot(element) {
  const targets = collectTypographyTargets(element);
  if (!targets.length) {
    return null;
  }

  const snapshots = targets.map((target) => (
    readTypographyValues(getComputedStyle(target), target.style)
  ));
  const [first, ...rest] = snapshots;
  const keys = Object.keys(first);
  const isUniform = rest.every((snapshot) => (
    keys.every((key) => snapshot[key] === first[key])
  ));

  if (!isUniform) {
    return null;
  }

  return {
    ...first,
    targetCount: targets.length,
  };
}

function snapshotFromElement(element) {
  if (!(element instanceof Element) || !element.isConnected) {
    return null;
  }

  const computedStyle = getComputedStyle(element);
  const inlineStyle = element.style;
  const rect = element.getBoundingClientRect();
  const parentRect = element.parentElement?.getBoundingClientRect();
  const relativeX = parentRect ? rect.left - parentRect.left : rect.left;
  const relativeY = parentRect ? rect.top - parentRect.top : rect.top;

  return {
    selector: buildSelector(element),
    tagName: element.tagName.toLowerCase(),
    size: FIELD_DEFS.size.map((field) => ({
      ...field,
      value: readValue(computedStyle, inlineStyle, field.property),
    })),
    boxModel: {
      margin: FIELD_DEFS.margin.map((field) => ({
        ...field,
        value: readValue(computedStyle, inlineStyle, field.property),
      })),
      padding: FIELD_DEFS.padding.map((field) => ({
        ...field,
        value: readValue(computedStyle, inlineStyle, field.property),
      })),
      border: FIELD_DEFS.border.map((field) => ({
        ...field,
        value: readValue(computedStyle, inlineStyle, field.property),
      })),
    },
    layout: {
      display: readValue(computedStyle, inlineStyle, "display"),
      flexDirection: readValue(computedStyle, inlineStyle, "flex-direction"),
      justifyContent: readValue(computedStyle, inlineStyle, "justify-content"),
      alignItems: readValue(computedStyle, inlineStyle, "align-items"),
      gap: readValue(computedStyle, inlineStyle, "gap"),
      flexWrap: readValue(computedStyle, inlineStyle, "flex-wrap"),
      inlineWidth: inlineStyle.getPropertyValue("width"),
      inlineHeight: inlineStyle.getPropertyValue("height"),
      computedWidth: computedStyle.getPropertyValue("width"),
      computedHeight: computedStyle.getPropertyValue("height"),
    },
    position: {
      position: readValue(computedStyle, inlineStyle, "position"),
      x: formatGeometryNumber(relativeX),
      y: formatGeometryNumber(relativeY),
      top: readValue(computedStyle, inlineStyle, "top"),
      right: readValue(computedStyle, inlineStyle, "right"),
      bottom: readValue(computedStyle, inlineStyle, "bottom"),
      left: readValue(computedStyle, inlineStyle, "left"),
      zIndex: readValue(computedStyle, inlineStyle, "z-index"),
    },
    shape: {
      borderRadius: readValue(computedStyle, inlineStyle, "border-radius"),
      borderTopLeftRadius: readValue(computedStyle, inlineStyle, "border-top-left-radius"),
      borderTopRightRadius: readValue(computedStyle, inlineStyle, "border-top-right-radius"),
      borderBottomRightRadius: readValue(computedStyle, inlineStyle, "border-bottom-right-radius"),
      borderBottomLeftRadius: readValue(computedStyle, inlineStyle, "border-bottom-left-radius"),
      overflow: readValue(computedStyle, inlineStyle, "overflow"),
    },
    typography: buildTypographySnapshot(element),
    fill: {
      background: readValue(computedStyle, inlineStyle, "background"),
      backgroundColor: readValue(computedStyle, inlineStyle, "background-color"),
    },
    stroke: {
      borderColor: readValue(computedStyle, inlineStyle, "border-color"),
      borderStyle: readValue(computedStyle, inlineStyle, "border-style"),
      borderTopWidth: readValue(computedStyle, inlineStyle, "border-top-width"),
      borderRightWidth: readValue(computedStyle, inlineStyle, "border-right-width"),
      borderBottomWidth: readValue(computedStyle, inlineStyle, "border-bottom-width"),
      borderLeftWidth: readValue(computedStyle, inlineStyle, "border-left-width"),
      borderTopColor: readValue(computedStyle, inlineStyle, "border-top-color"),
      borderRightColor: readValue(computedStyle, inlineStyle, "border-right-color"),
      borderBottomColor: readValue(computedStyle, inlineStyle, "border-bottom-color"),
      borderLeftColor: readValue(computedStyle, inlineStyle, "border-left-color"),
      borderTopStyle: readValue(computedStyle, inlineStyle, "border-top-style"),
      borderRightStyle: readValue(computedStyle, inlineStyle, "border-right-style"),
      borderBottomStyle: readValue(computedStyle, inlineStyle, "border-bottom-style"),
      borderLeftStyle: readValue(computedStyle, inlineStyle, "border-left-style"),
      boxShadow: normalizeShadowValue(inlineStyle.getPropertyValue(STROKE_BOX_SHADOW_VAR))
        || normalizeShadowValue(readValue(computedStyle, inlineStyle, "box-shadow")),
      layersData: inlineStyle.getPropertyValue(STROKE_LAYERS_VAR).trim(),
    },
    effects: {
      opacity: readValue(computedStyle, inlineStyle, "opacity"),
      boxShadow: readEffectsBoxShadowValue(computedStyle, inlineStyle),
      filter: readValue(computedStyle, inlineStyle, "filter"),
      backdropFilter: readBackdropFilterValue(computedStyle, inlineStyle),
      webkitBackdropFilter: inlineStyle.getPropertyValue("-webkit-backdrop-filter") || computedStyle.getPropertyValue("-webkit-backdrop-filter") || "",
      layersData: inlineStyle.getPropertyValue(EFFECTS_LAYERS_VAR).trim(),
    },
    rect: {
      width: rect.width,
      height: rect.height,
    },
  };
}

export function useStyles(selectedElement) {
  const [revision, setRevision] = useState(0);

  const snapshot = useMemo(
    () => snapshotFromElement(selectedElement),
    [selectedElement, revision],
  );
  const fontFamilyOptions = useMemo(
    () => buildFontFamilyOptions(snapshot?.typography?.fontFamily),
    [snapshot?.typography?.fontFamily],
  );
  const fontWeightOptions = useMemo(
    () => buildFontWeightOptions(snapshot?.typography?.fontFamily, snapshot?.typography?.fontWeight),
    [snapshot?.typography?.fontFamily, snapshot?.typography?.fontWeight],
  );

  const applyStyle = useCallback((property, nextValue) => {
    if (!(selectedElement instanceof Element) || !selectedElement.isConnected) {
      return;
    }

    if (property === "box-shadow") {
      const value = normalizeShadowValue(nextValue);
      if (!value) {
        selectedElement.style.removeProperty(EFFECTS_BOX_SHADOW_VAR);
      } else {
        selectedElement.style.setProperty(EFFECTS_BOX_SHADOW_VAR, value);
      }
      recomputeCombinedBoxShadow(selectedElement);
      setRevision((current) => current + 1);
      return;
    }

    const value = normalizeInputValue(property, nextValue);
    const targets = TYPOGRAPHY_STYLE_PROPS.has(property)
      ? collectTypographyTargets(selectedElement)
      : [selectedElement];

    for (const target of targets) {
      if (!value) {
        target.style.removeProperty(property);
      } else {
        target.style.setProperty(property, value);
      }
    }

    setRevision((current) => current + 1);
  }, [selectedElement]);

  const applyFill = useCallback((layers) => {
    if (!(selectedElement instanceof Element) || !selectedElement.isConnected) {
      return;
    }

    const visibleLayers = (layers || []).filter((layer) => layer.visible);

    if (!visibleLayers.length) {
      selectedElement.style.removeProperty("background");
      selectedElement.style.removeProperty("background-color");
      setRevision((current) => current + 1);
      return;
    }

    if (visibleLayers.length === 1) {
      selectedElement.style.removeProperty("background");
      selectedElement.style.setProperty("background-color", visibleLayers[0].value);
      setRevision((current) => current + 1);
      return;
    }

    selectedElement.style.removeProperty("background-color");
    selectedElement.style.setProperty(
      "background",
      visibleLayers.map((layer) => `linear-gradient(${layer.value}, ${layer.value})`).join(", "),
    );
    setRevision((current) => current + 1);
  }, [selectedElement]);

  const applyStroke = useCallback((layers) => {
    if (!(selectedElement instanceof Element) || !selectedElement.isConnected) {
      return;
    }

    ensureEffectBoxShadowStored(selectedElement);

    const normalizedLayers = sanitizeStrokeLayers(layers);
    if (normalizedLayers.length) {
      selectedElement.style.setProperty(STROKE_LAYERS_VAR, JSON.stringify(normalizedLayers));
    } else {
      selectedElement.style.removeProperty(STROKE_LAYERS_VAR);
    }

    clearStrokeBorderProperties(selectedElement.style);
    const { boxShadow } = buildStrokeStyleState(normalizedLayers);
    if (boxShadow) {
      selectedElement.style.setProperty(STROKE_BOX_SHADOW_VAR, boxShadow);
    } else {
      selectedElement.style.removeProperty(STROKE_BOX_SHADOW_VAR);
    }
    recomputeCombinedBoxShadow(selectedElement);
    setRevision((current) => current + 1);
  }, [selectedElement]);

  const applyEffects = useCallback((layers) => {
    if (!(selectedElement instanceof Element) || !selectedElement.isConnected) {
      return;
    }

    ensureEffectFilterBaseStored(selectedElement);
    ensureEffectBackdropFilterBaseStored(selectedElement);

    const normalizedLayers = sanitizeEffectsLayers(layers);
    if (normalizedLayers.length) {
      selectedElement.style.setProperty(EFFECTS_LAYERS_VAR, JSON.stringify(normalizedLayers));
    } else {
      selectedElement.style.removeProperty(EFFECTS_LAYERS_VAR);
    }

    const nextStyleState = buildEffectsStyleState(normalizedLayers);
    if (nextStyleState.boxShadow) {
      selectedElement.style.setProperty(EFFECTS_BOX_SHADOW_VAR, nextStyleState.boxShadow);
    } else {
      selectedElement.style.removeProperty(EFFECTS_BOX_SHADOW_VAR);
    }
    recomputeCombinedBoxShadow(selectedElement);

    const filterBase = normalizeFilterValue(selectedElement.style.getPropertyValue(EFFECTS_FILTER_BASE_VAR));
    const nextFilter = combineFilterValue(filterBase, nextStyleState.filterBlur);
    if (nextFilter) {
      selectedElement.style.setProperty("filter", nextFilter);
    } else {
      selectedElement.style.removeProperty("filter");
    }

    const backdropFilterBase = normalizeFilterValue(selectedElement.style.getPropertyValue(EFFECTS_BACKDROP_FILTER_BASE_VAR));
    const nextBackdropFilter = combineFilterValue(backdropFilterBase, nextStyleState.backdropBlur);
    if (nextBackdropFilter) {
      selectedElement.style.setProperty("backdrop-filter", nextBackdropFilter);
      selectedElement.style.setProperty("-webkit-backdrop-filter", nextBackdropFilter);
    } else {
      selectedElement.style.removeProperty("backdrop-filter");
      selectedElement.style.removeProperty("-webkit-backdrop-filter");
    }

    setRevision((current) => current + 1);
  }, [selectedElement]);

  const applyLayout = useCallback((action) => {
    if (!(selectedElement instanceof Element) || !selectedElement.isConnected) return;
    const el = selectedElement;
    if (action.type === 'toggle') {
      if (action.enable) {
        el.style.setProperty('display', 'flex');
        if (!el.style.getPropertyValue('flex-direction')) {
          el.style.setProperty('flex-direction', 'row');
        }
        el.style.setProperty('align-items', 'flex-start');
        el.style.setProperty('justify-content', 'flex-start');
      } else {
        el.style.setProperty('display', 'block');
        for (const p of ['flex-direction', 'justify-content', 'align-items', 'gap', 'flex-wrap']) {
          el.style.removeProperty(p);
        }
      }
    } else if (action.type === 'set-sizing') {
      const prop = action.axis === 'w' ? 'width' : 'height';
      if (action.mode === 'hug') el.style.setProperty(prop, 'fit-content');
      else if (action.mode === 'fill') el.style.setProperty(prop, '100%');
      else el.style.setProperty(prop, `${action.value}px`);
    } else if (action.type === 'set-size-pair') {
      el.style.setProperty('width', `${action.width}px`);
      el.style.setProperty('height', `${action.height}px`);
    } else if (action.type === 'set-alignment') {
      el.style.setProperty('align-items', action.alignItems);
      el.style.setProperty('justify-content', action.justifyContent);
    } else if (action.type === 'set-wrap') {
      el.style.setProperty('flex-wrap', action.enabled ? 'wrap' : 'nowrap');
    }
    setRevision((current) => current + 1);
  }, [selectedElement]);

  const copyComputedStyles = useCallback(async () => {
    if (!(selectedElement instanceof Element) || !selectedElement.isConnected) {
      return false;
    }

    const computedStyle = getComputedStyle(selectedElement);
    const payload = {};
    for (const name of computedStyle) {
      payload[name] = computedStyle.getPropertyValue(name);
    }

    await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
    return true;
  }, [selectedElement]);

  return {
    revision,
    snapshot,
    applyStyle,
    applyFill,
    applyStroke,
    applyEffects,
    applyLayout,
    copyComputedStyles,
    options: {
      display: DISPLAY_OPTIONS,
      flexDirection: FLEX_DIRECTION_OPTIONS,
      justifyContent: JUSTIFY_OPTIONS,
      alignItems: ALIGN_OPTIONS,
      flexWrap: WRAP_OPTIONS,
      position: POSITION_OPTIONS,
      overflow: OVERFLOW_OPTIONS,
      borderStyle: ["none", "solid", "dashed", "dotted", "double"],
      fontFamily: fontFamilyOptions,
      fontWeight: fontWeightOptions,
    },
  };
}
