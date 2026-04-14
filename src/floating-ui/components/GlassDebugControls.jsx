import { useEffect, useRef, useState } from "preact/hooks";
import { createPortal } from "preact/compat";
import { CloseIcon } from "./icons.jsx";
import { useDrag } from "../hooks/useDrag.js";
import { useLiquidGlass } from "../hooks/useLiquidGlass.js";

const DEFAULT_CONTROLS = {
  buttonSize: 44,
  bezelWidth: 18,
  glassThickness: 1,
  scaleRatio: 1,
};

const CONTROL_SCHEMA = [
  {
    key: "buttonSize",
    label: "BUTTON SIZE",
    min: 28,
    max: 120,
    step: 1,
    format: (value) => `${Math.round(value)}px`,
  },
  {
    key: "bezelWidth",
    label: "BEZEL WIDTH",
    min: 6,
    max: 48,
    step: 1,
    format: (value) => `${Math.round(value)}px`,
  },
  {
    key: "glassThickness",
    label: "GLASS THICKNESS",
    min: 0.2,
    max: 2,
    step: 0.01,
    format: (value) => value.toFixed(2),
  },
  {
    key: "scaleRatio",
    label: "SCALE RATIO",
    min: 0,
    max: 2,
    step: 0.01,
    format: (value) => value.toFixed(2),
  },
];

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function GlassSurface({
  className,
  controls,
  radius,
  bezelWidth,
  profileBias,
  minimal = false,
  specularHighlight = false,
  containerRef,
  style,
  children,
}) {
  const surfaceRef = useRef(null);
  const { svgProps, surfaceStyle, backdropStyle } = useLiquidGlass(surfaceRef, {
    radius,
    bezelWidth,
    profileBias,
    glassThickness: controls.glassThickness,
    scaleRatio: controls.scaleRatio,
  });

  const svgPortalTarget = typeof document === "undefined" ? null : document.documentElement;
  const svgFilter = svgProps ? (
    <svg
      className="floating-liquid-surface-svg"
      width="0"
      height="0"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <filter
          id={svgProps.filterId}
          x="0"
          y="0"
          width={String(svgProps.width)}
          height={String(svgProps.height)}
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={svgProps.href}
            x="0"
            y="0"
            width={String(svgProps.width)}
            height={String(svgProps.height)}
            result="liquid-map"
            preserveAspectRatio="none"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="liquid-map"
            scale={String(svgProps.scale)}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  ) : null;

  useEffect(() => {
    if (containerRef) {
      containerRef.current = surfaceRef.current;
    }
  }, [containerRef]);

  return (
    <div ref={surfaceRef} className={`floating-liquid-surface ${className}`} style={{ ...surfaceStyle, ...style }}>
      {svgPortalTarget && svgFilter ? createPortal(svgFilter, svgPortalTarget) : null}
      <div className="floating-liquid-surface-backdrop" style={backdropStyle} />
      {minimal ? null : <div className="floating-liquid-surface-progressive" style={backdropStyle} />}
      {minimal ? null : <div className="floating-liquid-surface-tint" />}
      {minimal && !specularHighlight ? null : <div className="floating-liquid-surface-highlight" />}
      <div className="floating-liquid-surface-content">{children}</div>
    </div>
  );
}

function GlassSlider({ control, value, onChange }) {
  return (
    <label className="floating-glass-debug-row">
      <span className="floating-glass-debug-label">{control.label}</span>
      <span className="floating-glass-debug-value">{control.format(value)}</span>
      <input
        className="floating-glass-debug-slider"
        type="range"
        min={control.min}
        max={control.max}
        step={control.step}
        value={value}
        onInput={(event) => {
          const next = Number(event.currentTarget.value);
          onChange(clamp(next, control.min, control.max));
        }}
      />
    </label>
  );
}

export function GlassDebugControls() {
  const [isOpen, setIsOpen] = useState(false);
  const [controls, setControls] = useState(DEFAULT_CONTROLS);
  const [panelPosition, setPanelPosition] = useState(null);
  const buttonSize = Math.round(controls.buttonSize);
  const panelDragRef = useRef(null);
  const panelRef = useRef(null);
  const {
    anchorStyle,
    corner,
    isDragging,
    startDrag,
    consumeClickSuppression,
  } = useDrag({
    storageKey: "floatingGlassDebuggerPosition",
    legacyStorageKey: "floatingGlassDebuggerCorner",
    defaultCorner: "bottom-left",
    itemSize: buttonSize,
  });

  const handleToggle = () => {
    if (isDragging || consumeClickSuppression()) {
      return;
    }

    setIsOpen((current) => !current);
  };

  useEffect(() => {
    const onPointerMove = (event) => {
      const drag = panelDragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) {
        return;
      }

      const nextLeft = Math.max(12, Math.min(window.innerWidth - drag.width - 12, event.clientX - drag.offsetX));
      const nextTop = Math.max(12, Math.min(window.innerHeight - drag.height - 12, event.clientY - drag.offsetY));
      setPanelPosition({ left: nextLeft, top: nextTop });
      if (event.cancelable) {
        event.preventDefault();
      }
    };

    const stopDrag = (event) => {
      const drag = panelDragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) {
        return;
      }
      panelDragRef.current = null;
    };

    window.addEventListener("pointermove", onPointerMove, true);
    window.addEventListener("pointerup", stopDrag, true);
    window.addEventListener("pointercancel", stopDrag, true);

    return () => {
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("pointerup", stopDrag, true);
      window.removeEventListener("pointercancel", stopDrag, true);
    };
  }, []);

  const startPanelDrag = (event) => {
    if (event.button !== 0) {
      return;
    }

    if (event.target.closest(".floating-glass-debug-close")) {
      return;
    }

    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) {
      return;
    }

    panelDragRef.current = {
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
    };

    setPanelPosition({ left: rect.left, top: rect.top });
    if (event.cancelable) {
      event.preventDefault();
    }
  };

  return (
    <div
      className={`floating-glass-debugger corner-${corner}${isOpen ? " is-open" : ""}${isDragging ? " is-dragging" : ""}`}
      style={anchorStyle}
    >
      <GlassSurface
        className="floating-glass-debug-orb"
        controls={controls}
        radius={buttonSize / 2}
        bezelWidth={controls.bezelWidth}
        profileBias={0.6}
        minimal
        specularHighlight
        style={{
          width: `${buttonSize}px`,
          height: `${buttonSize}px`,
          borderRadius: `${buttonSize / 2}px`,
        }}
      >
        <button
          type="button"
          className="floating-glass-debug-trigger"
          onClick={handleToggle}
          onPointerDown={startDrag}
          aria-label={isOpen ? "Close glass controls" : "Open glass controls"}
          title="Glass debug"
        >
        </button>
      </GlassSurface>

      {isOpen ? (
        <GlassSurface
          className="floating-glass-debug-panel"
          controls={controls}
          radius={28}
          bezelWidth={18}
          profileBias={0.45}
          containerRef={panelRef}
          style={panelPosition
            ? {
                position: "fixed",
                left: `${panelPosition.left}px`,
                top: `${panelPosition.top}px`,
                right: "auto",
                bottom: "auto",
              }
            : undefined}
        >
          <div className="floating-glass-debug-panel-header" onPointerDown={startPanelDrag}>
            <div>
              <div className="floating-glass-debug-panel-kicker">LIQUID GLASS</div>
              <div className="floating-glass-debug-panel-title">Refraction Controls</div>
            </div>
            <button
              type="button"
              className="floating-glass-debug-close"
              onClick={() => setIsOpen(false)}
              aria-label="Close glass control panel"
            >
              <CloseIcon />
            </button>
          </div>

          <div className="floating-glass-debug-preview">
            <div className="floating-glass-debug-preview-chip">SVG displacement map</div>
            <div className="floating-glass-debug-preview-copy">
              Bezel Width and Glass Thickness rebuild the displacement map. Scale Ratio only changes the
              final SVG filter scale.
            </div>
          </div>

          <div className="floating-glass-debug-controls">
            {CONTROL_SCHEMA.map((control) => (
              <GlassSlider
                key={control.key}
                control={control}
                value={controls[control.key]}
                onChange={(nextValue) => {
                  setControls((current) => ({
                    ...current,
                    [control.key]: nextValue,
                  }));
                }}
              />
            ))}
          </div>
        </GlassSurface>
      ) : null}
    </div>
  );
}
