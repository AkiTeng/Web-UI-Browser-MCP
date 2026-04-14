import { useEffect, useMemo, useRef, useState } from "preact/hooks";

const STORAGE_KEY = "floatingInspectorFabPosition";
const LEGACY_STORAGE_KEY = "floatingInspectorFabCorner";
const DEFAULT_CORNER = "bottom-right";
const EDGE_OFFSET = 20;
const FAB_SIZE = 44;
const DRAG_THRESHOLD = 8;

function getChromeStorage() {
  return globalThis.chrome?.storage?.local || null;
}

function getCornerStyle(corner, edgeOffset) {
  switch (corner) {
    case "top-left":
      return { top: `${edgeOffset}px`, left: `${edgeOffset}px` };
    case "top-right":
      return { top: `${edgeOffset}px`, right: `${edgeOffset}px` };
    case "bottom-left":
      return { bottom: `${edgeOffset}px`, left: `${edgeOffset}px` };
    case "bottom-right":
    default:
      return { bottom: `${edgeOffset}px`, right: `${edgeOffset}px` };
  }
}

function detectNearestCorner(clientX, clientY) {
  const horizontal = clientX <= window.innerWidth / 2 ? "left" : "right";
  const vertical = clientY <= window.innerHeight / 2 ? "top" : "bottom";
  return `${vertical}-${horizontal}`;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function normalizePosition(position, edgeOffset, itemSize) {
  if (!position || typeof position.x !== "number" || typeof position.y !== "number") {
    return null;
  }

  return {
    x: clamp(position.x, edgeOffset, window.innerWidth - itemSize - edgeOffset),
    y: clamp(position.y, edgeOffset, window.innerHeight - itemSize - edgeOffset),
  };
}

function getDefaultPositionFromCorner(corner, edgeOffset, itemSize) {
  switch (corner) {
    case "top-left":
      return { x: edgeOffset, y: edgeOffset };
    case "top-right":
      return { x: window.innerWidth - itemSize - edgeOffset, y: edgeOffset };
    case "bottom-left":
      return { x: edgeOffset, y: window.innerHeight - itemSize - edgeOffset };
    case "bottom-right":
    default:
      return {
        x: window.innerWidth - itemSize - edgeOffset,
        y: window.innerHeight - itemSize - edgeOffset,
      };
  }
}

export function useDrag(options = {}) {
  const storageKey = options.storageKey || STORAGE_KEY;
  const legacyStorageKey = options.legacyStorageKey || LEGACY_STORAGE_KEY;
  const defaultCorner = options.defaultCorner || DEFAULT_CORNER;
  const edgeOffset = options.edgeOffset ?? EDGE_OFFSET;
  const itemSize = options.itemSize ?? FAB_SIZE;
  const [savedPos, setSavedPos] = useState(null);
  // livePos is only non-null while the FAB is actively being dragged past the threshold.
  // It is NOT set on pointerdown — only once movement exceeds DRAG_THRESHOLD.
  const [livePos, setLivePos] = useState(null);

  // All per-gesture tracking lives in a ref so pointerdown never triggers a re-render.
  const trackRef = useRef(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    const storage = getChromeStorage();
    if (!storage) return;

    storage.get({ [storageKey]: null, [legacyStorageKey]: defaultCorner }).then((result) => {
      const nextPosition = normalizePosition(result?.[storageKey], edgeOffset, itemSize);
      if (nextPosition) {
        setSavedPos(nextPosition);
        return;
      }

      setSavedPos(getDefaultPositionFromCorner(result?.[legacyStorageKey] || defaultCorner, edgeOffset, itemSize));
    });
  }, [defaultCorner, edgeOffset, itemSize, legacyStorageKey, storageKey]);

  // Register move/up listeners once. All mutable state is read through refs.
  useEffect(() => {
    const onPointerMove = (event) => {
      const t = trackRef.current;
      if (!t || event.pointerId !== t.pointerId) return;

      const dx = event.clientX - t.startX;
      const dy = event.clientY - t.startY;

      // Use squared distance to avoid sqrt; matches Agentation's pattern.
      if (dx * dx + dy * dy < DRAG_THRESHOLD * DRAG_THRESHOLD) return;

      if (event.cancelable) event.preventDefault();

      t.didDrag = true;
      suppressClickRef.current = true;

      const x = clamp(event.clientX - t.offsetX, edgeOffset, window.innerWidth - itemSize - edgeOffset);
      const y = clamp(event.clientY - t.offsetY, edgeOffset, window.innerHeight - itemSize - edgeOffset);
      setLivePos({ x, y });
    };

    const onPointerUp = (event) => {
      const t = trackRef.current;
      if (!t || event.pointerId !== t.pointerId) return;

      if (t.didDrag) {
        const nextPosition = normalizePosition({
          x: event.clientX - t.offsetX,
          y: event.clientY - t.offsetY,
        }, edgeOffset, itemSize);

        if (nextPosition) {
          setSavedPos(nextPosition);
          getChromeStorage()?.set({ [storageKey]: nextPosition }).catch(() => {});
        }
      }

      trackRef.current = null;
      setLivePos(null);
    };

    window.addEventListener("pointermove", onPointerMove, true);
    window.addEventListener("pointerup", onPointerUp, true);
    window.addEventListener("pointercancel", onPointerUp, true);

    return () => {
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("pointercancel", onPointerUp, true);
    };
  }, [edgeOffset, itemSize, storageKey]); // Registered once for a given draggable config.

  const activePosition = livePos || savedPos;
  const corner = activePosition
    ? detectNearestCorner(activePosition.x + itemSize / 2, activePosition.y + itemSize / 2)
    : defaultCorner;

  const anchorStyle = useMemo(() => {
    const position = livePos || savedPos;
    if (position) {
      const isRight = corner.includes("right");
      const isBottom = corner.includes("bottom");
      return {
        [isRight ? "right" : "left"]: isRight
          ? `${window.innerWidth - position.x - itemSize}px`
          : `${position.x}px`,
        [isBottom ? "bottom" : "top"]: isBottom
          ? `${window.innerHeight - position.y - itemSize}px`
          : `${position.y}px`,
        ...(isRight ? { left: "auto" } : { right: "auto" }),
        ...(isBottom ? { top: "auto" } : { bottom: "auto" }),
      };
    }
    return getCornerStyle(defaultCorner, edgeOffset);
  }, [corner, defaultCorner, edgeOffset, itemSize, livePos, savedPos]);

  // Called from Fab's onPointerDown — writes to ref only, no state change.
  const startDrag = (event) => {
    if (event.button !== 0) return;
    suppressClickRef.current = false;
    const targetRect = event.currentTarget.getBoundingClientRect();
    trackRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - targetRect.left,
      offsetY: event.clientY - targetRect.top,
      didDrag: false,
    };
  };

  return {
    corner,
    anchorStyle,
    isDragging: livePos !== null,
    startDrag,
    consumeClickSuppression: () => {
      const shouldSuppress = suppressClickRef.current;
      suppressClickRef.current = false;
      return shouldSuppress;
    },
  };
}
