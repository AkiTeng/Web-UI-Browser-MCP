import { useEffect, useMemo, useRef, useState } from "preact/hooks";

const DRAG_THRESHOLD = 8;
const DEFAULT_SIZE = { width: 280, height: 76 };

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function GlassDraggable({ children, onDragStateChange, onPositionCommit, position }) {
  const anchorRef = useRef(null);
  const trackRef = useRef(null);
  const frameRef = useRef(0);
  const livePositionRef = useRef(position);
  const suppressClickRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);

  const applyPosition = useMemo(() => (nextPosition) => {
    const node = anchorRef.current;
    if (!node) return;
    node.style.left = `${nextPosition.x}px`;
    node.style.top = `${nextPosition.y}px`;
  }, []);

  useEffect(() => {
    livePositionRef.current = position;
    applyPosition(position);
  }, [applyPosition, position]);

  useEffect(() => {
    const flushPosition = () => {
      frameRef.current = 0;
      applyPosition(livePositionRef.current);
    };

    const queuePosition = (nextPosition) => {
      livePositionRef.current = nextPosition;
      if (!frameRef.current) {
        frameRef.current = requestAnimationFrame(flushPosition);
      }
    };

    const handlePointerMove = (event) => {
      const tracking = trackRef.current;
      if (!tracking || event.pointerId !== tracking.pointerId) return;

      const dx = event.clientX - tracking.startX;
      const dy = event.clientY - tracking.startY;
      if (!tracking.didDrag && dx * dx + dy * dy < DRAG_THRESHOLD * DRAG_THRESHOLD) return;

      if (event.cancelable) event.preventDefault();

      tracking.didDrag = true;
      suppressClickRef.current = true;
      if (!isDragging) {
        setIsDragging(true);
        onDragStateChange?.(true);
      }

      queuePosition({
        x: clamp(event.clientX - tracking.offsetX + tracking.width / 2, tracking.width / 2, window.innerWidth - tracking.width / 2),
        y: clamp(event.clientY - tracking.offsetY + tracking.height / 2, tracking.height / 2, window.innerHeight - tracking.height / 2),
      });
    };

    const handlePointerUp = (event) => {
      const tracking = trackRef.current;
      if (!tracking || event.pointerId !== tracking.pointerId) return;

      trackRef.current = null;
      if (frameRef.current) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = 0;
      }
      applyPosition(livePositionRef.current);
      if (tracking.didDrag) {
        onPositionCommit?.(livePositionRef.current);
      }
      setIsDragging(false);
      onDragStateChange?.(false);
    };

    const handleResize = () => {
      const nextPosition = {
        x: clamp(livePositionRef.current.x, DEFAULT_SIZE.width / 2, window.innerWidth - DEFAULT_SIZE.width / 2),
        y: clamp(livePositionRef.current.y, DEFAULT_SIZE.height / 2, window.innerHeight - DEFAULT_SIZE.height / 2),
      };
      livePositionRef.current = nextPosition;
      applyPosition(nextPosition);
      onPositionCommit?.(nextPosition);
    };

    window.addEventListener("pointermove", handlePointerMove, true);
    window.addEventListener("pointerup", handlePointerUp, true);
    window.addEventListener("pointercancel", handlePointerUp, true);
    window.addEventListener("resize", handleResize);

    return () => {
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
      window.removeEventListener("pointermove", handlePointerMove, true);
      window.removeEventListener("pointerup", handlePointerUp, true);
      window.removeEventListener("pointercancel", handlePointerUp, true);
      window.removeEventListener("resize", handleResize);
    };
  }, [applyPosition, isDragging, onDragStateChange, onPositionCommit]);

  const bindHandleProps = {
    onPointerDown: (event) => {
      if (event.button !== 0) return;
      const rect = event.currentTarget.getBoundingClientRect();
      suppressClickRef.current = false;
      trackRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        offsetX: event.clientX - rect.left,
        offsetY: event.clientY - rect.top,
        width: rect.width || DEFAULT_SIZE.width,
        height: rect.height || DEFAULT_SIZE.height,
        didDrag: false,
      };
    },
    onClickCapture: (event) => {
      if (!suppressClickRef.current) return;
      suppressClickRef.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };

  return (
    <div className="glass-draggable-anchor" ref={anchorRef}>
      {children({ bindHandleProps, isDragging })}
    </div>
  );
}
