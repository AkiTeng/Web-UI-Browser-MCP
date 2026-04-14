import { SparkIcon } from "./icons.jsx";

export function Toolbar({
  corner,
  anchorStyle,
  isOpen,
  isDragging,
  isPicking,
  hasSelection,
  isSelected,
  onToggle,
  onPick,
  onClear,
  onCopyCss,
  onPointerDown,
}) {
  const isRight = corner.includes("right");

  return (
    <div
      className="floating-inspector-toolbar"
      style={anchorStyle}
      data-open={isOpen ? "1" : "0"}
      data-side={isRight ? "right" : "left"}
      data-selected={isSelected ? "1" : "0"}
    >
      {/* FAB button — always at the anchor edge, handles toggle + drag */}
      <button
        type="button"
        className="floating-inspector-toolbar-fab"
        data-dragging={isDragging ? "1" : "0"}
        onClick={onToggle}
        onPointerDown={onPointerDown}
        aria-label="Toggle inspector"
      >
        <SparkIcon />
      </button>

      {/* Bar content — revealed as the container expands */}
      <div className="floating-inspector-toolbar-content" aria-hidden={!isOpen}>
        <span className="floating-inspector-toolbar-title">Inspector</span>
        <div className="floating-inspector-toolbar-actions">
          <button
            type="button"
            className={`floating-inspector-bar-button${isPicking ? " is-active" : ""}`}
            onClick={onPick}
            tabIndex={isOpen ? 0 : -1}
          >
            选取
          </button>
          <button
            type="button"
            className="floating-inspector-bar-button"
            disabled={!hasSelection}
            onClick={onClear}
            tabIndex={isOpen ? 0 : -1}
          >
            清除
          </button>
          <button
            type="button"
            className="floating-inspector-bar-button"
            disabled={!hasSelection}
            onClick={onCopyCss}
            tabIndex={isOpen ? 0 : -1}
          >
            复制 CSS
          </button>
        </div>
        <button
          type="button"
          className="floating-inspector-bar-button"
          onClick={onToggle}
          tabIndex={isOpen ? 0 : -1}
        >
          ✕
        </button>
      </div>
    </div>
  );
}
