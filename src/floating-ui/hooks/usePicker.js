import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { getSvgPath } from "figma-squircle";

const FLOATING_HOST_ATTR = "data-webui-float-host";
const FLOATING_OVERLAY_ATTR = "data-webui-float-overlay";
const FLOATING_LABEL_ATTR = "data-webui-float-label";
const PICKER_OVERLAY_Z_INDEX = "2147483644";
const SUPPORTS_DISPLAY_P3 =
  typeof CSS !== "undefined" &&
  typeof CSS.supports === "function" &&
  CSS.supports("color", "color(display-p3 0.14 0.60 1 / 0.9)");
const SUPPORTS_CLIP_PATH =
  typeof CSS !== "undefined" &&
  typeof CSS.supports === "function" &&
  CSS.supports("clip-path", `path("M0 0 L1 0 L1 1 Z")`);
const OVERLAY_BORDER_WIDTH = 2;

function applyOverlayStyles(node, styles) {
  const {
    shellColor = null,
    fillColor = null,
    shellColorP3 = null,
    fillColorP3 = null,
    ...rest
  } = styles;

  Object.assign(node.style, {
    position: "fixed",
    display: "none",
    pointerEvents: "none",
    boxSizing: "border-box",
    zIndex: PICKER_OVERLAY_Z_INDEX,
    background: "transparent",
    ...rest,
  });

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute(FLOATING_OVERLAY_ATTR, "1");
  svg.setAttribute("aria-hidden", "true");
  Object.assign(svg.style, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    pointerEvents: "none",
    overflow: "visible",
  });

  const fillPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
  fillPath.setAttribute(FLOATING_OVERLAY_ATTR, "1");
  fillPath.setAttribute("stroke", "none");
  fillPath.setAttribute(
    "fill",
    SUPPORTS_DISPLAY_P3 && fillColorP3 ? fillColorP3 : fillColor || "transparent",
  );

  const strokePath = document.createElementNS("http://www.w3.org/2000/svg", "path");
  strokePath.setAttribute(FLOATING_OVERLAY_ATTR, "1");
  strokePath.setAttribute("fill", "none");
  strokePath.setAttribute(
    "stroke",
    SUPPORTS_DISPLAY_P3 && shellColorP3 ? shellColorP3 : shellColor || "transparent",
  );
  strokePath.setAttribute("stroke-width", String(OVERLAY_BORDER_WIDTH));
  strokePath.setAttribute("vector-effect", "non-scaling-stroke");
  strokePath.setAttribute("stroke-linejoin", "round");

  svg.appendChild(fillPath);
  svg.appendChild(strokePath);
  node.appendChild(svg);
  return { svg, fillPath, strokePath };
}

function getSafeTarget(event) {
  if (event.target instanceof Element) {
    return event.target;
  }

  return document.elementFromPoint(event.clientX, event.clientY);
}

function isIgnoredElement(element) {
  return Boolean(
    element?.closest?.(
      `[${FLOATING_HOST_ATTR}="1"], [${FLOATING_OVERLAY_ATTR}="1"], [${FLOATING_LABEL_ATTR}="1"]`,
    ),
  );
}

function hideNode(node) {
  if (node) {
    node.style.display = "none";
  }
}

function getActivePanelSelect(hostElement) {
  const activeElement = hostElement?.shadowRoot?.activeElement;
  return activeElement instanceof HTMLSelectElement ? activeElement : null;
}

function resolveLengthToken(token, base) {
  const source = String(token ?? "").trim();
  if (!source) {
    return 0;
  }

  const numericValue = Number.parseFloat(source);
  if (!Number.isFinite(numericValue)) {
    return 0;
  }

  if (source.endsWith("%")) {
    return Math.max(0, (numericValue / 100) * base);
  }

  return Math.max(0, numericValue);
}

function parseCornerRadiusValue(value, widthBase, heightBase) {
  const [horizontalToken = "0", verticalToken = horizontalToken] = String(value ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const horizontalRadius = resolveLengthToken(horizontalToken, widthBase);
  const verticalRadius = resolveLengthToken(verticalToken, heightBase);
  return Math.min(horizontalRadius, verticalRadius);
}

function readCornerRadii(element, rect) {
  const style = getComputedStyle(element);
  return {
    topLeftCornerRadius: parseCornerRadiusValue(style.borderTopLeftRadius, rect.width, rect.height),
    topRightCornerRadius: parseCornerRadiusValue(style.borderTopRightRadius, rect.width, rect.height),
    bottomRightCornerRadius: parseCornerRadiusValue(style.borderBottomRightRadius, rect.width, rect.height),
    bottomLeftCornerRadius: parseCornerRadiusValue(style.borderBottomLeftRadius, rect.width, rect.height),
  };
}

function buildSquirclePath(width, height, radii) {
  if (width <= 0 || height <= 0) {
    return "";
  }

  const cornerRadius = Math.max(
    radii.topLeftCornerRadius || 0,
    radii.topRightCornerRadius || 0,
    radii.bottomRightCornerRadius || 0,
    radii.bottomLeftCornerRadius || 0,
  );

  return getSvgPath({
    cornerRadius,
    width,
    height,
    cornerSmoothing: 1,
    preserveSmoothing: true,
    ...radii,
  });
}

function updateOverlay(node, element) {
  if (!(element instanceof Element) || !element.isConnected) {
    hideNode(node);
    return;
  }

  const rect = element.getBoundingClientRect();
  const svg = node.firstElementChild;
  node.style.display = "block";
  node.style.left = `${rect.left}px`;
  node.style.top = `${rect.top}px`;
  node.style.width = `${rect.width}px`;
  node.style.height = `${rect.height}px`;

  const radii = readCornerRadii(element, rect);
  const maxRadius = Math.max(
    radii.topLeftCornerRadius,
    radii.topRightCornerRadius,
    radii.bottomRightCornerRadius,
    radii.bottomLeftCornerRadius,
  );
  node.style.borderRadius = `${maxRadius}px`;

  if (!(svg instanceof SVGSVGElement)) {
    return;
  }

  const fillPathNode = svg.firstElementChild;
  const strokePathNode = svg.lastElementChild;
  if (!(fillPathNode instanceof SVGPathElement) || !(strokePathNode instanceof SVGPathElement)) {
    return;
  }

  const innerWidth = Math.max(0, rect.width - OVERLAY_BORDER_WIDTH * 2);
  const innerHeight = Math.max(0, rect.height - OVERLAY_BORDER_WIDTH * 2);
  const innerRadii = {
    topLeftCornerRadius: Math.max(0, radii.topLeftCornerRadius - OVERLAY_BORDER_WIDTH),
    topRightCornerRadius: Math.max(0, radii.topRightCornerRadius - OVERLAY_BORDER_WIDTH),
    bottomRightCornerRadius: Math.max(0, radii.bottomRightCornerRadius - OVERLAY_BORDER_WIDTH),
    bottomLeftCornerRadius: Math.max(0, radii.bottomLeftCornerRadius - OVERLAY_BORDER_WIDTH),
  };

  const outerPath = buildSquirclePath(rect.width, rect.height, radii);
  const innerPath = buildSquirclePath(innerWidth, innerHeight, innerRadii);
  svg.setAttribute("viewBox", `0 0 ${Math.max(rect.width, 1)} ${Math.max(rect.height, 1)}`);
  fillPathNode.setAttribute("d", innerPath || "");
  fillPathNode.setAttribute("transform", `translate(${OVERLAY_BORDER_WIDTH} ${OVERLAY_BORDER_WIDTH})`);
  strokePathNode.setAttribute("d", outerPath || "");
}

function updateLabel(node, element) {
  if (!(element instanceof Element) || !element.isConnected) {
    hideNode(node);
    return;
  }

  const rect = element.getBoundingClientRect();
  node.textContent = `${element.tagName.toLowerCase()} · ${Math.round(rect.width)}×${Math.round(rect.height)}`;
  node.style.display = "block";
  node.style.left = `${Math.max(8, rect.left)}px`;
  node.style.top = `${Math.max(8, rect.top - 28)}px`;
}

export function usePicker({
  hoverEnabled,
  selectEnabled,
  hostElement,
  selectedElement,
  refreshToken,
  suppressSelectedOverlayToken = 0,
  onSelectElement,
  onEscape,
}) {
  const hoveredElementRef = useRef(null);
  const hoverOverlayRef = useRef(null);
  const selectedOverlayRef = useRef(null);
  const hoverLabelRef = useRef(null);
  const suppressSelectedOverlayRef = useRef(false);
  const suppressTimeoutRef = useRef(null);

  useEffect(() => {
    const hoverOverlay = document.createElement("div");
    hoverOverlay.setAttribute(FLOATING_OVERLAY_ATTR, "1");
    applyOverlayStyles(hoverOverlay, {
      shellColor: "rgba(11, 153, 255, 0.84)",
      fillColor: "rgba(11, 153, 255, 0.02)",
      shellColorP3: "color(display-p3 0.14 0.60 1 / 0.86)",
      fillColorP3: "color(display-p3 0.14 0.60 1 / 0.025)",
    });

    const selectedOverlay = document.createElement("div");
    selectedOverlay.setAttribute(FLOATING_OVERLAY_ATTR, "1");
    applyOverlayStyles(selectedOverlay, {
      shellColor: "#0B99FF",
      fillColor: "rgba(11, 153, 255, 0.01)",
      shellColorP3: "color(display-p3 0.14 0.60 1 / 0.98)",
      fillColorP3: "color(display-p3 0.14 0.60 1 / 0.015)",
    });

    const hoverLabel = document.createElement("div");
    hoverLabel.setAttribute(FLOATING_LABEL_ATTR, "1");
    Object.assign(hoverLabel.style, {
      position: "fixed",
      display: "none",
      pointerEvents: "none",
      zIndex: PICKER_OVERLAY_Z_INDEX,
      padding: "5px 8px",
      borderRadius: "999px",
      background: "rgba(18,18,18,0.94)",
      color: "#fafafa",
      fontFamily: '"SF Pro Text", "Segoe UI", sans-serif',
      fontSize: "11px",
      lineHeight: "1",
      letterSpacing: "0.01em",
      boxShadow: "0 8px 18px rgba(0,0,0,0.24)",
    });

    document.documentElement.appendChild(hoverOverlay);
    document.documentElement.appendChild(selectedOverlay);
    document.documentElement.appendChild(hoverLabel);

    hoverOverlayRef.current = hoverOverlay;
    selectedOverlayRef.current = selectedOverlay;
    hoverLabelRef.current = hoverLabel;

    return () => {
      if (suppressTimeoutRef.current) {
        clearTimeout(suppressTimeoutRef.current);
      }
      hoverOverlay.remove();
      selectedOverlay.remove();
      hoverLabel.remove();
    };
  }, []);

  useEffect(() => {
    if (!suppressSelectedOverlayToken) {
      return;
    }

    suppressSelectedOverlayRef.current = true;
    hideNode(selectedOverlayRef.current);

    if (suppressTimeoutRef.current) {
      clearTimeout(suppressTimeoutRef.current);
    }

    suppressTimeoutRef.current = window.setTimeout(() => {
      suppressSelectedOverlayRef.current = false;
      if (selectedElement instanceof Element && selectedElement.isConnected) {
        updateOverlay(selectedOverlayRef.current, selectedElement);
      } else {
        hideNode(selectedOverlayRef.current);
      }
      suppressTimeoutRef.current = null;
    }, 1500);
  }, [selectedElement, suppressSelectedOverlayToken]);

  useLayoutEffect(() => {
    const updateSelected = () => {
      if (suppressSelectedOverlayRef.current) {
        hideNode(selectedOverlayRef.current);
        return;
      }

      if (selectedElement instanceof Element && selectedElement.isConnected) {
        updateOverlay(selectedOverlayRef.current, selectedElement);
      } else {
        hideNode(selectedOverlayRef.current);
      }
    };

    updateSelected();

    const onViewportChange = () => {
      if (hoverEnabled) {
        updateOverlay(hoverOverlayRef.current, hoveredElementRef.current);
        updateLabel(hoverLabelRef.current, hoveredElementRef.current);
      }
      updateSelected();
    };

    window.addEventListener("scroll", onViewportChange, true);
    window.addEventListener("resize", onViewportChange, true);

    return () => {
      window.removeEventListener("scroll", onViewportChange, true);
      window.removeEventListener("resize", onViewportChange, true);
    };
  }, [hoverEnabled, refreshToken, selectedElement]);

  useEffect(() => {
    if (!hoverEnabled && !selectEnabled) {
      hoveredElementRef.current = null;
      hideNode(hoverOverlayRef.current);
      hideNode(hoverLabelRef.current);
      return;
    }

    let frameId = 0;

    const renderHover = (target) => {
      if (!(target instanceof Element) || isIgnoredElement(target) || target === hostElement) {
        hoveredElementRef.current = null;
        hideNode(hoverOverlayRef.current);
        hideNode(hoverLabelRef.current);
        return;
      }

      hoveredElementRef.current = target;
      updateOverlay(hoverOverlayRef.current, target);
      updateLabel(hoverLabelRef.current, target);
    };

    const onMove = (event) => {
      const nextTarget = getSafeTarget(event);
      if (frameId) {
        cancelAnimationFrame(frameId);
      }

      frameId = requestAnimationFrame(() => {
        renderHover(nextTarget);
      });
    };

    const onClick = (event) => {
      if (!selectEnabled) {
        return;
      }

      const activePanelSelect = getActivePanelSelect(hostElement);
      if (activePanelSelect) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        if (!event.composedPath().includes(hostElement)) {
          activePanelSelect.blur();
        }
        return;
      }

      const target = getSafeTarget(event);
      if (!(target instanceof Element) || isIgnoredElement(target) || target === hostElement) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      onSelectElement(target);
    };

    const onKeyDown = (event) => {
      if (event.key !== "Escape") {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      onEscape();
    };

    document.addEventListener("mousemove", onMove, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKeyDown, true);

    return () => {
      if (frameId) {
        cancelAnimationFrame(frameId);
      }
      document.removeEventListener("mousemove", onMove, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [hoverEnabled, hostElement, onEscape, onSelectElement, selectEnabled]);
}
