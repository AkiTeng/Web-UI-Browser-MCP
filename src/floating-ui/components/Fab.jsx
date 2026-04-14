import { SparkIcon } from "./icons.jsx";

export function Fab({ active, selected, anchorStyle, isDragging, onClick, onPointerDown }) {
  return (
    <button
      type="button"
      className={`floating-inspector-fab${active ? " is-active" : ""}${selected ? " is-selected" : ""}`}
      style={anchorStyle}
      onClick={onClick}
      onPointerDown={onPointerDown}
      aria-label="Toggle floating inspector"
      data-dragging={isDragging ? "1" : "0"}
    >
      <SparkIcon />
    </button>
  );
}
