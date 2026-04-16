(() => {
  const EVENT_NAME = "webui:liquidgl:bridge";
  const STATE_KEY = "__webUiLiquidGlBridge";

  if (window[STATE_KEY]) {
    return;
  }

  const instances = new Map();

  function normalizeInstance(instance) {
    if (Array.isArray(instance)) {
      return instance[0] || null;
    }
    return instance || null;
  }

  function renderInstance(instance) {
    instance?.updateMetrics?.();
    instance?.renderer?.render?.();
  }

  function updateInstance(instance, options) {
    if (!instance) {
      return;
    }

    Object.assign(instance.options, options);

    if (typeof options.shadow === "boolean" && typeof instance.setShadow === "function") {
      instance.setShadow(options.shadow);
    }

    if (typeof options.tilt === "boolean" && typeof instance.setTilt === "function") {
      instance.setTilt(options.tilt);
    }

    renderInstance(instance);
  }

  function ensureInstance(id, selector, options) {
    const element = document.querySelector(selector);
    if (!element || typeof window.liquidGL !== "function") {
      return;
    }

    const existing = instances.get(id);
    if (existing?.element === element) {
      updateInstance(existing.instance, options);
      return;
    }

    const instance = normalizeInstance(
      window.liquidGL({
        ...options,
        target: selector,
      }),
    );

    if (!instance) {
      return;
    }

    instances.set(id, {
      element,
      instance,
      selector,
    });
  }

  function cleanupInstance(id) {
    const existing = instances.get(id);
    if (!existing) {
      return;
    }

    const { instance } = existing;
    instance?._sizeObs?.disconnect?.();
    instance?._unbindTiltHandlers?.();
    instance?.setShadow?.(false);
    instance?._destroyMirrorCanvas?.();
    instances.delete(id);
  }

  document.addEventListener(EVENT_NAME, (event) => {
    const detail = event.detail || {};
    const { action, id, selector, options } = detail;

    if (!id) {
      return;
    }

    if (action === "unmount") {
      cleanupInstance(id);
      return;
    }

    if (!selector || !options) {
      return;
    }

    if (action === "mount") {
      ensureInstance(id, selector, options);
      return;
    }

    if (action === "update") {
      const existing = instances.get(id);
      if (existing) {
        updateInstance(existing.instance, options);
      } else {
        ensureInstance(id, selector, options);
      }
    }
  });

  window[STATE_KEY] = {
    eventName: EVENT_NAME,
  };
})();
