function isReadableColor(value) {
  if (!value) {
    return false;
  }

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
  if (!value) {
    return null;
  }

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
  if (!color) {
    return null;
  }

  return `rgb(${Math.round(color.r)}, ${Math.round(color.g)}, ${Math.round(color.b)})`;
}

function toRgba(color, alpha) {
  if (!color) {
    return null;
  }

  return `rgba(${Math.round(color.r)}, ${Math.round(color.g)}, ${Math.round(color.b)}, ${alpha})`;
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
      best = { score, color };
    }
  }

  return best ? toRgb(best.color) : "rgb(243, 244, 246)";
}

function findAccentValue(referenceElement) {
  const accentCandidate =
    referenceElement?.querySelector?.("button, [role='button'], a[href], input, textarea") ||
    document.querySelector("button, [role='button'], a[href], input, textarea");

  if (!accentCandidate) {
    return null;
  }

  const style = getComputedStyle(accentCandidate);
  return pickFirstReadableValue(
    [style.backgroundColor, style.borderColor, style.color, style.caretColor],
    null,
  );
}

export function buildSelector(element) {
  if (!(element instanceof Element)) {
    return null;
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

export function extractPageTheme(target) {
  const rootStyle = getComputedStyle(document.documentElement);
  const bodyStyle = getComputedStyle(document.body || document.documentElement);
  const targetStyle = getComputedStyle(target);
  const faviconNode = document.querySelector("link[rel*='icon']");
  const accent = findAccentValue(target);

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
      accent: pickFirstReadableValue([accent, targetStyle.borderColor, targetStyle.color], "rgb(15, 15, 16)"),
      accentStrong: pickFirstReadableValue([accent, targetStyle.color, bodyStyle.color], "rgb(15, 15, 16)"),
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

export function buildSelectionPayload(element) {
  if (!(element instanceof Element) || !element.isConnected) {
    return null;
  }

  const rect = element.getBoundingClientRect();

  return {
    url: location.href,
    title: document.title,
    host: location.host,
    selector: buildSelector(element),
    tagName: element.tagName.toLowerCase(),
    textPreview: (element.innerText || element.textContent || "").replace(/\s+/g, " ").trim().slice(0, 4000),
    htmlSnippet: element.outerHTML.slice(0, 12000),
    pageTheme: extractPageTheme(element),
    rect: {
      x: window.scrollX + rect.left,
      y: window.scrollY + rect.top,
      width: rect.width,
      height: rect.height,
    },
  };
}
