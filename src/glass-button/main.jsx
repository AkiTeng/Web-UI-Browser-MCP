import { render } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import styles from "./styles.css?inline";
import { GlassDraggable } from "./GlassDraggable.jsx";
import { GlassButton } from "./GlassButton.jsx";
import { PropsMenu } from "./PropsMenu.jsx";

const STYLE_ATTR = "data-glass-button-demo-styles";
const DEFAULT_PROPS = {
  displacementScale: 96,
  blurAmount: 0.16,
  saturation: 175,
  aberrationIntensity: 3,
  elasticity: 0.22,
  cornerRadius: 999,
  overLight: false,
  mode: "standard",
};

function ensureDemoStyles() {
  if (typeof document === "undefined") return;
  let styleNode = document.head.querySelector(`[${STYLE_ATTR}]`);
  if (!styleNode) {
    styleNode = document.createElement("style");
    styleNode.setAttribute(STYLE_ATTR, "1");
    styleNode.textContent = styles;
    document.head.appendChild(styleNode);
  }
}

function getMenuPlacement(position) {
  if (position.y < 240) {
    return position.x > window.innerWidth - 260 ? "bottom-left" : "bottom-right";
  }
  return position.x > window.innerWidth - 260 ? "top-left" : "top-right";
}

function GlassButtonDemoApp() {
  const appRef = useRef(null);
  const [glassProps, setGlassProps] = useState(DEFAULT_PROPS);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPlacement, setMenuPlacement] = useState("top-right");
  const [dragPosition, setDragPosition] = useState({
    x: Math.round(window.innerWidth / 2),
    y: Math.round(window.innerHeight / 2),
  });
  const [isDragging, setIsDragging] = useState(false);

  const controls = useMemo(() => ([
    { key: "displacementScale", label: "Displacement", min: 0, max: 150, step: 1, formatValue: (value) => String(value) },
    { key: "blurAmount", label: "Blur", min: 0, max: 1, step: 0.01, formatValue: (value) => Number(value).toFixed(2) },
    { key: "saturation", label: "Saturation", min: 80, max: 200, step: 1, formatValue: (value) => `${value}%` },
    { key: "aberrationIntensity", label: "Aberration", min: 0, max: 8, step: 0.1, formatValue: (value) => Number(value).toFixed(1) },
    { key: "elasticity", label: "Elasticity", min: 0, max: 0.6, step: 0.01, formatValue: (value) => Number(value).toFixed(2) },
    { key: "cornerRadius", label: "Radius", min: 16, max: 999, step: 1, formatValue: (value) => (Number(value) >= 999 ? "Full" : `${value}px`) },
  ]), []);

  useEffect(() => {
    ensureDemoStyles();
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const updatePlacement = () => setMenuPlacement(getMenuPlacement(dragPosition));
    updatePlacement();
    window.addEventListener("resize", updatePlacement);
    return () => window.removeEventListener("resize", updatePlacement);
  }, [dragPosition, menuOpen]);

  useEffect(() => {
    if (isDragging) setMenuOpen(false);
  }, [isDragging]);

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (!menuOpen) return;
      if (event.target.closest(".glass-button-demo__menu-card")) return;
      setMenuOpen(false);
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    return () => document.removeEventListener("pointerdown", handlePointerDown, true);
  }, [menuOpen]);

  const handleValueChange = (key, value) => {
    setGlassProps((current) => ({ ...current, [key]: value }));
  };

  return (
    <div className="glass-demo-app" ref={appRef}>
      <GlassDraggable onDragStateChange={setIsDragging} onPositionCommit={setDragPosition} position={dragPosition}>
        {({ bindHandleProps, isDragging: dragging }) => (
          <>
            <GlassButton
              appContainerRef={appRef}
              bindHandleProps={bindHandleProps}
              glassProps={glassProps}
              isDragging={dragging}
              isMenuOpen={menuOpen}
              onToggleMenu={() => setMenuOpen((current) => !current)}
            />
            <PropsMenu
              controls={controls}
              onChange={handleValueChange}
              onClose={() => setMenuOpen(false)}
              onReset={() => setGlassProps(DEFAULT_PROPS)}
              open={menuOpen}
              placement={menuPlacement}
              value={glassProps}
            />
          </>
        )}
      </GlassDraggable>
    </div>
  );
}

const mountNode = document.getElementById("app");
if (mountNode) {
  ensureDemoStyles();
  render(<GlassButtonDemoApp />, mountNode);
}
