import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "preact/hooks";
import { Bar } from "./components/Bar.jsx";
import { Panel } from "./components/Panel.jsx";
import { buildSelectionPayload, extractPageTheme } from "./dom-inspection.js";
import { useDrag } from "./hooks/useDrag.js";
import { usePicker } from "./hooks/usePicker.js";
import { useStyles } from "./hooks/useStyles.js";

const PANEL_ENTER_DURATION = 200;
const PANEL_EXIT_DURATION = 100;

const initialState = {
  mode: "idle",
  panelVisible: false,
  selectedElement: null,
};

function reducer(state, action) {
  switch (action.type) {
    case "toggle-open":
      return state.mode === "idle"
        ? { ...state, mode: "picking", panelVisible: false }
        : { ...initialState };
    case "start-picking":
      return {
        ...state,
        mode: "picking",
        panelVisible: false,
      };
    case "select-element":
      return {
        ...state,
        mode: "selected",
        selectedElement: action.element,
        panelVisible: true,
      };
    case "clear-selection":
      return {
        ...state,
        mode: "picking",
        selectedElement: null,
        panelVisible: false,
      };
    case "close-panel":
      return {
        ...state,
        mode: "picking",
        selectedElement: null,
        panelVisible: false,
      };
    case "close-all":
      return { ...initialState };
    default:
      return state;
  }
}

export function App({ hostElement }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [statusMessage, setStatusMessage] = useState("");
  const [strokeOverlaySuppressToken, setStrokeOverlaySuppressToken] = useState(0);
  const [panelRenderState, setPanelRenderState] = useState(null);
  const [panelAnimationState, setPanelAnimationState] = useState("exit");
  const [panelLastPosition, setPanelLastPosition] = useState({ left: 24, top: 24 });
  const [panelFrozenPosition, setPanelFrozenPosition] = useState(null);
  const statusTimeoutRef = useRef(null);
  const panelTransitionTimerRef = useRef(null);
  const panelEnterFrameRef = useRef(null);
  const latestPanelPayloadRef = useRef(null);
  const { corner, anchorStyle, isDragging, startDrag, consumeClickSuppression } = useDrag();
  const { revision, snapshot, applyStyle, applyFill, applyStroke, applyEffects, applyLayout, copyComputedStyles, options } = useStyles(state.selectedElement);

  const barOpen = state.mode !== "idle";
  const selectEnabled = barOpen;

  useEffect(() => {
    if (!globalThis.chrome?.runtime?.id) {
      return;
    }

    const onMessage = (message) => {
      if (message?.type === "float-picker:clear") {
        dispatch({ type: "clear-selection" });
        return false;
      }

      if (message?.type === "float-picker:suspend") {
        dispatch({ type: "close-all" });
        return false;
      }

      return false;
    };

    chrome.runtime.onMessage.addListener(onMessage);
    return () => {
      chrome.runtime.onMessage.removeListener(onMessage);
    };
  }, []);

  useEffect(() => {
    if (!(state.selectedElement instanceof Element) || state.selectedElement.isConnected) {
      return;
    }

    if (globalThis.chrome?.runtime?.id) {
      chrome.runtime.sendMessage({
        type: "float-picker:cleared",
        pageTheme: null,
      }).catch(() => {});
    }

    dispatch({ type: "clear-selection" });
  }, [state.selectedElement]);

  useEffect(() => {
    if (!globalThis.chrome?.runtime?.id) {
      return;
    }

    if (!(state.selectedElement instanceof Element) || !state.selectedElement.isConnected) {
      return;
    }

    const selection = buildSelectionPayload(state.selectedElement);
    if (!selection) {
      return;
    }

    chrome.runtime.sendMessage({
      type: "float-picker:selected",
      selection,
    }).catch(() => {});
  }, [revision, state.selectedElement]);

  usePicker({
    hoverEnabled: barOpen,
    selectEnabled,
    hostElement,
    selectedElement: state.selectedElement,
    refreshToken: revision,
    suppressSelectedOverlayToken: strokeOverlaySuppressToken,
    onSelectElement: (element) => dispatch({ type: "select-element", element }),
    onEscape: () => {
      if (state.selectedElement) {
        clearFloatingSelection();
        return;
      }

      closeFloatingInspector();
    },
  });

  const handleCopyCss = async () => {
    try {
      await copyComputedStyles();
    } catch {
      // Keep copy failures silent to avoid adding a separate status tip.
    }
  };

  const handleApplyStroke = useCallback((layers) => {
    setStrokeOverlaySuppressToken((current) => current + 1);
    applyStroke(layers);
  }, [applyStroke]);

  const showStatusMessage = useCallback((message) => {
    setStatusMessage(message);
    if (statusTimeoutRef.current) {
      window.clearTimeout(statusTimeoutRef.current);
    }
    statusTimeoutRef.current = window.setTimeout(() => {
      setStatusMessage("");
      statusTimeoutRef.current = null;
    }, 1200);
  }, []);

  useEffect(() => (
    () => {
      if (statusTimeoutRef.current) {
        window.clearTimeout(statusTimeoutRef.current);
      }
      if (panelTransitionTimerRef.current) {
        window.clearTimeout(panelTransitionTimerRef.current);
      }
      if (panelEnterFrameRef.current) {
        cancelAnimationFrame(panelEnterFrameRef.current);
      }
    }
  ), []);

  const currentPanelPayload = useMemo(() => (
    state.panelVisible && snapshot
      ? {
          snapshot,
          selectedElement: state.selectedElement,
          options,
        }
      : null
  ), [options, snapshot, state.panelVisible, state.selectedElement]);

  useEffect(() => {
    latestPanelPayloadRef.current = currentPanelPayload;
  }, [currentPanelPayload]);

  const clearPanelTimers = () => {
    if (panelTransitionTimerRef.current) {
      window.clearTimeout(panelTransitionTimerRef.current);
      panelTransitionTimerRef.current = null;
    }
    if (panelEnterFrameRef.current) {
      cancelAnimationFrame(panelEnterFrameRef.current);
      panelEnterFrameRef.current = null;
    }
  };

  const startPanelEnter = (nextPayload) => {
    if (!nextPayload) {
      return;
    }
    clearPanelTimers();
    setPanelFrozenPosition(null);
    setPanelRenderState(nextPayload);
    setPanelAnimationState("initial");
    panelEnterFrameRef.current = requestAnimationFrame(() => {
      setPanelAnimationState("enter");
      panelTransitionTimerRef.current = window.setTimeout(() => {
        setPanelAnimationState("entered");
        panelTransitionTimerRef.current = null;
      }, PANEL_ENTER_DURATION);
    });
  };

  const startPanelExit = (afterExit) => {
    clearPanelTimers();
    setPanelFrozenPosition(panelLastPosition);
    setPanelAnimationState("exit");
    panelTransitionTimerRef.current = window.setTimeout(() => {
      panelTransitionTimerRef.current = null;
      afterExit?.();
    }, PANEL_EXIT_DURATION);
  };

  useEffect(() => {
    if (currentPanelPayload) {
      if (!panelRenderState) {
        startPanelEnter(currentPanelPayload);
        return;
      }

      if (panelRenderState.selectedElement === currentPanelPayload.selectedElement) {
        setPanelRenderState(currentPanelPayload);
        return;
      }

      if (panelAnimationState === "exit") {
        return;
      }

      startPanelExit(() => {
        const nextPayload = latestPanelPayloadRef.current;
        if (nextPayload) {
          startPanelEnter(nextPayload);
        } else {
          setPanelFrozenPosition(null);
          setPanelRenderState(null);
        }
      });
      return;
    }

    if (!panelRenderState || panelAnimationState === "exit") {
      return;
    }

    startPanelExit(() => {
      setPanelFrozenPosition(null);
      setPanelRenderState(null);
    });
  }, [currentPanelPayload, panelAnimationState, panelRenderState]);

  const clearFloatingSelection = () => {
    const pageTheme =
      state.selectedElement instanceof Element && state.selectedElement.isConnected
        ? extractPageTheme(state.selectedElement)
        : null;

    dispatch({ type: "clear-selection" });

    if (globalThis.chrome?.runtime?.id) {
      chrome.runtime.sendMessage({
        type: "float-picker:cleared",
        pageTheme,
      }).catch(() => {});
    }
  };

  const deleteSelectedElement = () => {
    if (!(state.selectedElement instanceof Element) || !state.selectedElement.isConnected) {
      return;
    }

    if (
      state.selectedElement === document.documentElement ||
      state.selectedElement === document.body
    ) {
      return;
    }

    const pageTheme = extractPageTheme(state.selectedElement);
    state.selectedElement.remove();
    dispatch({ type: "clear-selection" });

    if (globalThis.chrome?.runtime?.id) {
      chrome.runtime.sendMessage({
        type: "float-picker:cleared",
        pageTheme,
      }).catch(() => {});
    }
  };

  const closeFloatingInspector = () => {
    const pageTheme =
      state.selectedElement instanceof Element && state.selectedElement.isConnected
        ? extractPageTheme(state.selectedElement)
        : null;

    dispatch({ type: "close-all" });

    if (globalThis.chrome?.runtime?.id) {
      chrome.runtime.sendMessage({
        type: "float-picker:cleared",
        pageTheme,
      }).catch(() => {});
    }
  };

  const handleToolbarToggle = () => {
    if (isDragging || consumeClickSuppression()) {
      return false;
    }

    if (barOpen) {
      closeFloatingInspector();
      return true;
    }

    dispatch({ type: "toggle-open" });
    return true;
  };

  return (
    <div className="floating-inspector-root" data-corner={corner}>
      <Bar
        corner={corner}
        anchorStyle={anchorStyle}
        isOpen={barOpen}
        isDragging={isDragging}
        isPicking={selectEnabled}
        hasSelection={Boolean(state.selectedElement)}
        onToggle={handleToolbarToggle}
        onPointerDown={startDrag}
        onPick={() => dispatch({ type: "start-picking" })}
        onClear={deleteSelectedElement}
        onCopyCss={handleCopyCss}
        onClose={closeFloatingInspector}
      />
      <div
        className="floating-inspector-status"
        style={anchorStyle}
        data-hidden={statusMessage ? "0" : "1"}
      >
        {statusMessage}
      </div>

      {panelRenderState ? (
        <Panel
          snapshot={panelRenderState.snapshot}
          selectedElement={panelRenderState.selectedElement}
          options={panelRenderState.options}
          animationState={panelAnimationState}
          forcedPosition={panelAnimationState === "exit" ? panelFrozenPosition : null}
          onPositionChange={setPanelLastPosition}
          onCommitStyle={applyStyle}
          onApplyFill={applyFill}
          onApplyStroke={handleApplyStroke}
          onApplyEffects={applyEffects}
          onApplyLayout={applyLayout}
          onCopySuccess={() => showStatusMessage("Copy Success")}
          onClose={clearFloatingSelection}
        />
      ) : null}
    </div>
  );
}
