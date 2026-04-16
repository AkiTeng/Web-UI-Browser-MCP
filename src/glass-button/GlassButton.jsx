import LiquidGlass from "liquid-glass-react";

function SparkleGlyph() {
  return (
    <svg aria-hidden="true" className="glass-button-demo__glyph" viewBox="0 0 24 24">
      <path d="M12 2.75 14.17 9.83 21.25 12l-7.08 2.17L12 21.25l-2.17-7.08L2.75 12l7.08-2.17L12 2.75Z" fill="currentColor" />
    </svg>
  );
}

export function GlassButton({ appContainerRef, bindHandleProps, glassProps, isDragging, isMenuOpen, onToggleMenu }) {
  return (
    <>
      <div className={`glass-button-demo__interaction-shell${isDragging ? " is-dragging" : ""}`} {...bindHandleProps} onClick={onToggleMenu} />
      <div className="glass-button-demo__visual-shell">
        <LiquidGlass
          aberrationIntensity={glassProps.aberrationIntensity}
          blurAmount={glassProps.blurAmount}
          cornerRadius={glassProps.cornerRadius}
          displacementScale={glassProps.displacementScale}
          elasticity={isDragging ? 0 : glassProps.elasticity}
          mode={glassProps.mode}
          mouseContainer={appContainerRef}
          overLight={glassProps.overLight}
          padding="10px 16px 10px 14px"
          saturation={glassProps.saturation}
          style={{ position: "relative", top: "50%", left: "50%" }}
        >
          <div className="glass-button-demo__button-content">
            <span className="glass-button-demo__glyph-wrap"><SparkleGlyph /></span>
            <span className="glass-button-demo__label-copy">
              <strong>Glass</strong>
              <span>{isMenuOpen ? "Adjusting" : "Open controls"}</span>
            </span>
            <span className="glass-button-demo__status-pill">{glassProps.mode}</span>
          </div>
        </LiquidGlass>
      </div>
    </>
  );
}
