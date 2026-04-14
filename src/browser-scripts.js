const SELECTED_ATTR = "data-web-ui-mcp-selected";

function selectorBuilderSource() {
  return `
    const buildSelector = (element) => {
      if (!(element instanceof Element)) return null;
      const parts = [];
      let current = element;
      while (current && current.nodeType === Node.ELEMENT_NODE && current !== document.body) {
        let part = current.tagName.toLowerCase();
        if (current.id) {
          part += "#" + CSS.escape(current.id);
          parts.unshift(part);
          break;
        }
        const classNames = Array.from(current.classList).slice(0, 2);
        if (classNames.length) {
          part += classNames.map((name) => "." + CSS.escape(name)).join("");
        }
        const parent = current.parentElement;
        if (parent) {
          const siblings = Array.from(parent.children).filter((child) => child.tagName === current.tagName);
          if (siblings.length > 1) {
            part += ":nth-of-type(" + (siblings.indexOf(current) + 1) + ")";
          }
        }
        parts.unshift(part);
        current = current.parentElement;
      }
      return parts.join(" > ");
    };
  `;
}

export function buildPickerInstallScript(bindingName) {
  return `
    (() => {
      const bindingName = ${JSON.stringify(bindingName)};
      const selectedAttr = ${JSON.stringify(SELECTED_ATTR)};
      ${selectorBuilderSource()}

      if (window.__webUiMcpPicker?.active) {
        return { status: "already-enabled" };
      }

      const callBridge = (type, payload = {}) => {
        try {
          window[bindingName](JSON.stringify({ type, payload, timestamp: Date.now() }));
        } catch {}
      };

      const supportsDisplayP3 =
        typeof CSS !== "undefined" &&
        typeof CSS.supports === "function" &&
        CSS.supports("color", "color(display-p3 0.06 0.65 0.91 / 0.9)");
      const supportsSmoothCorner =
        typeof CSS !== "undefined" &&
        typeof CSS.supports === "function" &&
        CSS.supports("corner-shape", "superellipse(0.6)");
      const readRadius = (element) => getComputedStyle(element).borderRadius || "12px";
      const applyOverlayColorSystem = (node) => {
        node.style.border = "2px solid transparent";
        node.style.borderColor = "#0ea5e9";
        node.style.backgroundColor = "rgba(14, 165, 233, 0.12)";

        if (supportsDisplayP3) {
          node.style.borderColor = "color(display-p3 0.06 0.65 0.91 / 0.94)";
          node.style.backgroundColor = "color(display-p3 0.06 0.65 0.91 / 0.14)";
        }

        if (supportsSmoothCorner) {
          node.style.setProperty("corner-shape", "superellipse(0.6)");
        }
      };

      const overlay = document.createElement("div");
      overlay.setAttribute("data-web-ui-mcp-overlay", "1");
      Object.assign(overlay.style, {
        position: "fixed",
        zIndex: "2147483647",
        pointerEvents: "none",
        borderRadius: "12px",
        boxSizing: "border-box",
        display: "none",
      });
      applyOverlayColorSystem(overlay);
      document.documentElement.appendChild(overlay);

      const highlight = (element) => {
        if (!(element instanceof Element)) {
          overlay.style.display = "none";
          return;
        }
        const rect = element.getBoundingClientRect();
        overlay.style.display = "block";
        overlay.style.left = rect.left + "px";
        overlay.style.top = rect.top + "px";
        overlay.style.width = rect.width + "px";
        overlay.style.height = rect.height + "px";
        overlay.style.borderRadius = readRadius(element);
      };

      const stop = (reason) => {
        document.removeEventListener("mousemove", onMove, true);
        document.removeEventListener("click", onClick, true);
        document.removeEventListener("keydown", onKeyDown, true);
        overlay.remove();
        delete window.__webUiMcpPicker;
        callBridge("picker:stopped", { reason });
      };

      const onMove = (event) => {
        const target = event.target instanceof Element ? event.target : document.elementFromPoint(event.clientX, event.clientY);
        highlight(target);
      };

      const onClick = (event) => {
        const target = event.target instanceof Element ? event.target : null;
        if (!target) {
          return;
        }

        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();

        document
          .querySelectorAll("[" + selectedAttr + "=\\"1\\"]")
          .forEach((element) => element.removeAttribute(selectedAttr));

        target.setAttribute(selectedAttr, "1");
        const rect = target.getBoundingClientRect();

        callBridge("picker:selected", {
          selector: buildSelector(target),
          tagName: target.tagName.toLowerCase(),
          text: (target.innerText || "").slice(0, 4000),
          htmlSnippet: target.outerHTML.slice(0, 15000),
          rect: {
            x: window.scrollX + rect.left,
            y: window.scrollY + rect.top,
            width: rect.width,
            height: rect.height,
          },
        });

        stop("selected");
      };

      const onKeyDown = (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          stop("escape");
        }
      };

      document.addEventListener("mousemove", onMove, true);
      document.addEventListener("click", onClick, true);
      document.addEventListener("keydown", onKeyDown, true);
      window.__webUiMcpPicker = { active: true, stop };

      callBridge("picker:enabled", { url: location.href });
      return { status: "enabled" };
    })()
  `;
}

export function buildTraceStartScript(bindingName) {
  return `
    (() => {
      const bindingName = ${JSON.stringify(bindingName)};
      if (window.__webUiMcpTrace?.active) {
        return { status: "already-active" };
      }

      const emit = (type, payload = {}) => {
        try {
          window[bindingName](JSON.stringify({ type, payload, timestamp: Date.now() }));
        } catch {}
      };

      const cleanups = [];

      const originalFetch = window.fetch;
      window.fetch = async function (...args) {
        const id = crypto.randomUUID();
        const input = args[0];
        const init = args[1] || {};
        const url = typeof input === "string" ? input : input?.url || null;
        const method = init.method || (typeof input === "object" && input?.method) || "GET";
        emit("trace:fetch:start", { id, url, method });
        try {
          const response = await originalFetch.apply(this, args);
          emit("trace:fetch:end", {
            id,
            url: response.url,
            status: response.status,
            ok: response.ok,
          });
          return response;
        } catch (error) {
          emit("trace:fetch:error", {
            id,
            url,
            error: String(error?.message || error),
          });
          throw error;
        }
      };
      cleanups.push(() => {
        window.fetch = originalFetch;
      });

      const originalOpen = XMLHttpRequest.prototype.open;
      const originalSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function (method, url, ...rest) {
        this.__webUiMcp = { id: crypto.randomUUID(), method, url };
        return originalOpen.call(this, method, url, ...rest);
      };
      XMLHttpRequest.prototype.send = function (...args) {
        const meta = this.__webUiMcp || { id: crypto.randomUUID(), method: "GET", url: null };
        emit("trace:xhr:start", meta);
        this.addEventListener("loadend", () => {
          emit("trace:xhr:end", {
            ...meta,
            status: this.status,
            ok: this.status >= 200 && this.status < 400,
          });
        }, { once: true });
        return originalSend.apply(this, args);
      };
      cleanups.push(() => {
        XMLHttpRequest.prototype.open = originalOpen;
        XMLHttpRequest.prototype.send = originalSend;
      });

      const observer = new MutationObserver((records) => {
        const summary = records.slice(0, 20).map((record) => ({
          type: record.type,
          target: record.target instanceof Element ? record.target.tagName.toLowerCase() : null,
          attributeName: record.attributeName || null,
          addedNodes: record.addedNodes.length,
          removedNodes: record.removedNodes.length,
        }));
        emit("trace:dom", { count: records.length, summary });
      });
      observer.observe(document, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: false,
      });
      cleanups.push(() => observer.disconnect());

      const clickHandler = (event) => {
        const target = event.target instanceof Element ? event.target : null;
        emit("trace:ui:click", {
          selector: target ? target.tagName.toLowerCase() : null,
          text: target ? (target.innerText || "").slice(0, 200) : null,
        });
      };
      const inputHandler = (event) => {
        const target = event.target instanceof Element ? event.target : null;
        emit("trace:ui:input", {
          selector: target ? target.tagName.toLowerCase() : null,
          valuePreview: "value" in (target || {}) ? String(target.value || "").slice(0, 120) : null,
        });
      };
      document.addEventListener("click", clickHandler, true);
      document.addEventListener("input", inputHandler, true);
      cleanups.push(() => {
        document.removeEventListener("click", clickHandler, true);
        document.removeEventListener("input", inputHandler, true);
      });

      const originalPushState = history.pushState.bind(history);
      const originalReplaceState = history.replaceState.bind(history);
      history.pushState = (...args) => {
        const result = originalPushState(...args);
        emit("trace:route", { mode: "pushState", url: location.href });
        return result;
      };
      history.replaceState = (...args) => {
        const result = originalReplaceState(...args);
        emit("trace:route", { mode: "replaceState", url: location.href });
        return result;
      };
      window.addEventListener("popstate", () => {
        emit("trace:route", { mode: "popstate", url: location.href });
      });
      cleanups.push(() => {
        history.pushState = originalPushState;
        history.replaceState = originalReplaceState;
      });

      window.__webUiMcpTrace = {
        active: true,
        stop() {
          for (const cleanup of cleanups.reverse()) {
            try {
              cleanup();
            } catch {}
          }
          delete window.__webUiMcpTrace;
          return { status: "stopped" };
        },
      };

      emit("trace:enabled", { url: location.href });
      return { status: "enabled" };
    })()
  `;
}

export function buildSelectBySelectorScript(selector) {
  return `
    (() => {
      ${selectorBuilderSource()}
      const selectedAttr = ${JSON.stringify(SELECTED_ATTR)};
      const node = document.querySelector(${JSON.stringify(selector)});
      if (!(node instanceof Element)) {
        return { error: "Selector did not match any element." };
      }

      document
        .querySelectorAll("[" + selectedAttr + "=\\"1\\"]")
        .forEach((element) => element.removeAttribute(selectedAttr));

      node.setAttribute(selectedAttr, "1");
      const rect = node.getBoundingClientRect();
      return {
        selector: buildSelector(node),
        inputSelector: ${JSON.stringify(selector)},
        tagName: node.tagName.toLowerCase(),
        text: (node.innerText || "").slice(0, 4000),
        rect: {
          x: window.scrollX + rect.left,
          y: window.scrollY + rect.top,
          width: rect.width,
          height: rect.height,
        },
      };
    })()
  `;
}

export function buildTraceStopScript() {
  return `
    (() => {
      if (!window.__webUiMcpTrace?.active) {
        return { status: "not-active" };
      }
      return window.__webUiMcpTrace.stop();
    })()
  `;
}

export function buildSelectedComponentSnapshotScript() {
  return `
    (() => {
      ${selectorBuilderSource()}
      const node = document.querySelector(${JSON.stringify(`[${SELECTED_ATTR}="1"]`)});
      if (!(node instanceof Element)) {
        return { error: "No selected component. Run picker.enable first." };
      }

      const computed = getComputedStyle(node);
      const computedStyles = {};
      for (let index = 0; index < computed.length; index += 1) {
        const property = computed[index];
        computedStyles[property] = computed.getPropertyValue(property);
      }

      const rect = node.getBoundingClientRect();
      return {
        selector: buildSelector(node),
        tagName: node.tagName.toLowerCase(),
        id: node.id || null,
        classes: Array.from(node.classList),
        attributes: Array.from(node.attributes).map((attribute) => ({
          name: attribute.name,
          value: attribute.value,
        })),
        text: (node.innerText || "").slice(0, 20000),
        outerHTML: node.outerHTML,
        descendantCount: node.querySelectorAll("*").length,
        rect: {
          x: window.scrollX + rect.left,
          y: window.scrollY + rect.top,
          width: rect.width,
          height: rect.height,
        },
        computedStyles,
      };
    })()
  `;
}

export function buildSelectedAssetManifestScript() {
  return `
    (() => {
      ${selectorBuilderSource()}
      const root = document.querySelector(${JSON.stringify(`[${SELECTED_ATTR}="1"]`)});
      if (!(root instanceof Element)) {
        return { error: "No selected component. Run picker.enable first." };
      }

      const collectUrls = (value) => {
        const matches = String(value || "").match(/url\\((['"]?)(.*?)\\1\\)/g) || [];
        return matches
          .map((match) => {
            const inner = match.replace(/^url\\((['"]?)/, "").replace(/\\)$/, "").replace(/^['"]|['"]$/g, "");
            return inner;
          })
          .filter(Boolean);
      };

      const urlItems = [];
      const inlineSvgs = [];
      const fontFamilies = new Set();
      const cssFiles = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
        .map((link) => link.href)
        .filter(Boolean);
      const pageIcons = Array.from(document.querySelectorAll('link[rel*="icon"]'))
        .map((link) => link.href)
        .filter(Boolean);

      const nodes = [root, ...root.querySelectorAll("*")];
      nodes.forEach((node, index) => {
        if (!(node instanceof Element)) return;

        const selector = buildSelector(node);
        const style = getComputedStyle(node);
        if (style.fontFamily) {
          fontFamilies.add(style.fontFamily);
        }

        if (node instanceof HTMLImageElement && node.currentSrc) {
          urlItems.push({ kind: "image", url: node.currentSrc, selector });
        }

        if (node instanceof HTMLSourceElement && node.srcset) {
          node.srcset
            .split(",")
            .map((entry) => entry.trim().split(" ")[0])
            .filter(Boolean)
            .forEach((url) => urlItems.push({ kind: "source", url, selector }));
        }

        if (node instanceof HTMLVideoElement && node.poster) {
          urlItems.push({ kind: "poster", url: node.poster, selector });
        }

        ["backgroundImage", "maskImage", "borderImageSource"].forEach((property) => {
          collectUrls(style[property]).forEach((url) => {
            urlItems.push({ kind: "style-url", url, selector, property });
          });
        });

        if (node.tagName.toLowerCase() === "svg") {
          inlineSvgs.push({
            name: "inline-svg-" + index,
            selector,
            content: node.outerHTML,
          });
        }
      });

      return {
        selector: buildSelector(root),
        cssFiles,
        pageIcons,
        fontFamilies: Array.from(fontFamilies),
        urlItems,
        inlineSvgs,
      };
    })()
  `;
}

export function buildFrameworkDetectionScript() {
  return `
    (() => {
      const flags = {
        react: Boolean(window.__REACT_DEVTOOLS_GLOBAL_HOOK__ || document.querySelector('[data-reactroot], [data-reactid]')),
        next: Boolean(window.__NEXT_DATA__ || document.getElementById('__NEXT_DATA__')),
        vue: Boolean(window.__VUE__ || document.querySelector('[data-v-app]')),
        nuxt: Boolean(window.__NUXT__ || document.getElementById('__NUXT_DATA__') || document.getElementById('__nuxt')),
        angular: Boolean(document.querySelector('[ng-version]') || window.ng),
        svelte: Boolean(document.querySelector('[data-sveltekit-preload-data]')),
      };

      const heuristics = Object.entries(flags)
        .filter(([, value]) => value)
        .map(([key]) => key);

      return {
        url: location.href,
        title: document.title,
        heuristics,
        globals: {
          hasReactHook: Boolean(window.__REACT_DEVTOOLS_GLOBAL_HOOK__),
          hasNextData: Boolean(window.__NEXT_DATA__),
          hasNuxt: Boolean(window.__NUXT__),
          hasVue: Boolean(window.__VUE__),
          ngVersion: document.querySelector('[ng-version]')?.getAttribute('ng-version') || null,
        },
        rootMarkers: Array.from(document.querySelectorAll('[id], [data-testid], [data-v-app]'))
          .slice(0, 50)
          .map((node) => ({
            tag: node.tagName.toLowerCase(),
            id: node.id || null,
            testId: node.getAttribute('data-testid'),
          })),
        scriptUrls: Array.from(document.scripts)
          .map((script) => script.src)
          .filter(Boolean),
      };
    })()
  `;
}

export function buildActionScript(action) {
  return `
    ((action) => {
      const target = action.useSelected
        ? document.querySelector(${JSON.stringify(`[${SELECTED_ATTR}="1"]`)})
        : document.querySelector(action.selector);

      if (!(target instanceof Element)) {
        return { ok: false, error: "Target not found" };
      }

      target.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });

      if (action.kind === "click") {
        target.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
        target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
        target.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
        target.click();
        return { ok: true, action: action.kind };
      }

      if (action.kind === "type" || action.kind === "input") {
        const value = String(action.text || "");
        target.focus();
        const descriptor =
          Object.getOwnPropertyDescriptor(target.__proto__, "value") ||
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value") ||
          Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");
        if (descriptor?.set) {
          descriptor.set.call(target, value);
        } else {
          target.value = value;
        }
        target.dispatchEvent(new Event("input", { bubbles: true }));
        target.dispatchEvent(new Event("change", { bubbles: true }));
        return { ok: true, action: action.kind, valueLength: value.length };
      }

      if (action.kind === "press") {
        target.focus();
        const key = action.key || "Enter";
        target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
        target.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
        return { ok: true, action: action.kind, key };
      }

      return { ok: false, error: "Unsupported action kind" };
    })(${JSON.stringify(action)})
  `;
}

export { SELECTED_ATTR };
