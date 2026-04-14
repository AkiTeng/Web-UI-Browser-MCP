import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { CloseIcon, CursorIcon, DeleteIcon, SparkIcon } from "./icons.jsx";

function Button({ active, disabled, onClick, className = "", ariaLabel, children }) {
  return (
    <button
      type="button"
      className={`floating-inspector-bar-button${active ? " is-active" : ""}${className ? ` ${className}` : ""}`}
      disabled={disabled}
      onClick={onClick}
      aria-label={ariaLabel}
      title={ariaLabel}
    >
      {children}
    </button>
  );
}

function BarCopyAnimatedIcon({ copied }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <g className={`floating-inspector-icon-state ${copied ? "is-hidden-scaled" : "is-visible-scaled"}`}>
        <path
          d="M11.2998 8.83499C11.8489 8.83499 12.3011 8.83432 12.6679 8.86429C13.0424 8.8949 13.3867 8.96039 13.7099 9.12503C14.2114 9.38053 14.6195 9.78862 14.875 10.2901C15.0396 10.6133 15.1051 10.9576 15.1357 11.3321C15.1657 11.6989 15.165 12.1511 15.165 12.7002V16.2998C15.165 16.8489 15.1657 17.3011 15.1357 17.668C15.1051 18.0425 15.0396 18.3868 14.875 18.71C14.6195 19.2114 14.2114 19.6195 13.7099 19.875C13.3867 20.0396 13.0424 20.1051 12.6679 20.1357C12.3011 20.1657 11.8489 20.165 11.2998 20.165H7.70018C7.15111 20.165 6.69889 20.1657 6.33202 20.1357C5.95753 20.1051 5.61322 20.0396 5.29004 19.875C4.78859 19.6195 4.3805 19.2114 4.125 18.71C3.96036 18.3868 3.89487 18.0425 3.86426 17.668C3.83428 17.3011 3.83496 16.8489 3.83496 16.2998V12.7002C3.83496 12.1511 3.83428 11.6989 3.86426 11.3321C3.89487 10.9576 3.96036 10.6133 4.125 10.2901C4.3805 9.78862 4.78859 9.38053 5.29004 9.12503C5.61322 8.96039 5.95753 8.8949 6.33202 8.86429C6.69889 8.83432 7.15111 8.83499 7.70018 8.83499H11.2998ZM7.70018 10.1651C7.12916 10.1651 6.74057 10.1659 6.44042 10.1905C6.14815 10.2143 5.99807 10.2573 5.89355 10.3106C5.6426 10.4385 5.43849 10.6426 5.31054 10.8936C5.25729 10.9981 5.21432 11.1482 5.19043 11.4405C5.1659 11.7406 5.16504 12.1292 5.16504 12.7002V16.2998C5.16504 16.8708 5.1659 17.2594 5.19043 17.5596C5.21432 17.8519 5.25729 18.0019 5.31054 18.1064C5.43849 18.3574 5.6426 18.5615 5.89355 18.6895C5.99807 18.7427 6.14815 18.7857 6.44042 18.8096C6.74057 18.8341 7.12916 18.835 7.70018 18.835H11.2998C11.8708 18.835 12.2594 18.8341 12.5595 18.8096C12.8518 18.7857 13.0019 18.7427 13.1064 18.6895C13.3574 18.5615 13.5615 18.3574 13.6894 18.1064C13.7427 18.0019 13.7856 17.8519 13.8095 17.5596C13.8341 17.2594 13.8349 16.8708 13.8349 16.2998V12.7002C13.8349 12.1292 13.8341 11.7406 13.8095 11.4405C13.7856 11.1482 13.7427 10.9981 13.6894 10.8936C13.5615 10.6426 13.3574 10.4385 13.1064 10.3106C13.0019 10.2573 12.8518 10.2143 12.5595 10.1905C12.2594 10.1659 11.8708 10.1651 11.2998 10.1651H7.70018ZM16.2998 3.83501C16.8488 3.83501 17.3011 3.83433 17.6679 3.86431C18.0424 3.89492 18.3867 3.9604 18.7099 4.12505C19.2114 4.38055 19.6195 4.78863 19.875 5.29008C20.0396 5.61327 20.1051 5.95757 20.1357 6.33207C20.1657 6.69894 20.165 7.15115 20.165 7.70023V12C20.165 12.4326 20.1685 12.746 20.1142 13.0196C19.9039 14.0767 19.0767 14.904 18.0195 15.1143C17.746 15.1686 17.4325 15.1651 17 15.1651C16.6327 15.1651 16.3349 14.8673 16.3349 14.5C16.3349 14.1327 16.6327 13.835 17 13.835C17.4965 13.835 17.6479 13.832 17.7607 13.8096C18.2901 13.7042 18.7041 13.2901 18.8095 12.7608C18.832 12.648 18.8349 12.4966 18.8349 12V7.70023C18.8349 7.12921 18.834 6.74061 18.8095 6.44047C18.7856 6.14819 18.7427 5.99812 18.6894 5.8936C18.5615 5.64264 18.3574 5.43854 18.1064 5.31059C18.0019 5.25733 17.8518 5.21436 17.5595 5.19047C17.2594 5.16595 16.8708 5.16508 16.2998 5.16508H12C11.5034 5.16508 11.352 5.16804 11.2392 5.19047C10.7099 5.29588 10.2958 5.70991 10.1904 6.2393C10.168 6.35206 10.165 6.50351 10.165 7.00004C10.165 7.36731 9.86725 7.66507 9.49998 7.66507C9.13272 7.66507 8.83495 7.36731 8.83495 7.00004C8.83495 6.5675 8.83139 6.25403 8.88573 5.98051C9.09601 4.92333 9.92327 4.09608 10.9804 3.88579C11.254 3.83146 11.5674 3.83501 12 3.83501H16.2998Z"
          fill="currentColor"
        />
      </g>
      <g className={`floating-inspector-icon-state ${copied ? "is-visible-scaled" : "is-hidden-scaled"}`}>
        <path
          d="M12 2.33496C17.3378 2.33496 21.665 6.66217 21.665 12C21.665 17.3378 17.3378 21.665 12 21.665C6.66217 21.665 2.33496 17.3378 2.33496 12C2.33496 6.66217 6.66217 2.33496 12 2.33496ZM12 3.66504C7.39671 3.66504 3.66504 7.39671 3.66504 12C3.66504 16.6033 7.39671 20.335 12 20.335C16.6033 20.335 20.335 16.6033 20.335 12C20.335 7.39671 16.6033 3.66504 12 3.66504ZM14.9297 7.9082C15.1186 7.59337 15.5269 7.49096 15.8418 7.67969C16.1566 7.86859 16.259 8.2769 16.0703 8.5918L11.5703 16.0918C11.4595 16.2765 11.2655 16.3965 11.0508 16.4131C10.8362 16.4295 10.627 16.3411 10.4893 16.1758L7.98926 13.1758C7.75416 12.8937 7.79216 12.4744 8.07422 12.2393C8.35633 12.0042 8.77561 12.0422 9.01074 12.3242L10.9111 14.6045L14.9297 7.9082Z"
          fill="currentColor"
        />
      </g>
    </svg>
  );
}

export function Bar({
  corner,
  anchorStyle,
  isOpen,
  isDragging,
  hasSelection,
  isPicking,
  onToggle,
  onPointerDown,
  onPick,
  onClear,
  onCopyCss,
  onClose,
}) {
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef(null);
  const expandsRight = corner.endsWith("left");
  const divider = <span className="floating-inspector-bar-divider" aria-hidden="true" />;

  useEffect(() => (
    () => {
      if (copiedTimerRef.current) {
        window.clearTimeout(copiedTimerRef.current);
      }
    }
  ), []);

  const handleCopy = useCallback(async () => {
    if (copied || !hasSelection) {
      return;
    }

    await onCopyCss?.();
    setCopied(true);
    if (copiedTimerRef.current) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copiedTimerRef.current = null;
    }, 1200);
  }, [copied, hasSelection, onCopyCss]);

  const closeButton = (
    <Button className="floating-inspector-bar-close floating-inspector-bar-icon" ariaLabel="Close" onClick={onClose}>
      <CloseIcon />
    </Button>
  );
  const toolbarActions = (
    <div className="floating-inspector-bar-actions">
      <Button className="floating-inspector-bar-icon" ariaLabel="Pick" active={isPicking} onClick={onPick}>
        <CursorIcon />
      </Button>
      <Button className="floating-inspector-bar-icon" ariaLabel="Delete" disabled={!hasSelection} onClick={onClear}>
        <DeleteIcon />
      </Button>
      <Button
        className={`floating-inspector-bar-icon floating-inspector-bar-copy${copied ? " is-copied" : ""}`}
        ariaLabel={copied ? "Copied CSS" : "Copy CSS"}
        disabled={!hasSelection}
        onClick={handleCopy}
      >
        <BarCopyAnimatedIcon copied={copied} />
      </Button>
    </div>
  );

  return (
    <div
      className={`floating-inspector-toolbar corner-${corner}${isOpen ? " is-open" : ""}${isDragging ? " is-dragging" : ""}${hasSelection ? " is-selected" : ""}`}
      style={anchorStyle}
      data-open={isOpen ? "1" : "0"}
    >
      <div className="floating-inspector-toolbar-shell">
        <button
          type="button"
          className={`floating-inspector-toolbar-toggle${isOpen ? " is-hidden" : " is-visible"}`}
          onPointerDown={onPointerDown}
          onClick={onToggle}
          aria-label="Toggle floating inspector"
        >
          <SparkIcon />
        </button>

        <div className={`floating-inspector-toolbar-controls${isOpen ? " is-visible" : " is-hidden"}`}>
          {expandsRight ? closeButton : null}
          {expandsRight ? divider : null}
          {toolbarActions}
          {expandsRight ? null : divider}
          {expandsRight ? null : closeButton}
        </div>
      </div>
    </div>
  );
}
