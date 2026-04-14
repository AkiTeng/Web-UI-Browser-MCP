import { render } from "preact";
import { App } from "./App.jsx";
import { GlassDebugControls } from "./components/GlassDebugControls.jsx";
import styles from "./styles.css?inline";

const HOST_ATTR = "data-webui-float-host";
const BOOTSTRAP_KEY = "__webUiFloatingInspectorBootstrapped";

function bootstrap() {
  if (window[BOOTSTRAP_KEY]) {
    return;
  }

  window[BOOTSTRAP_KEY] = true;

  // ── Existing floating inspector (Shadow DOM) ──────────────────────────────
  const host = document.createElement("div");
  host.setAttribute(HOST_ATTR, "1");
  Object.assign(host.style, {
    position: "fixed",
    left: "0",
    top: "0",
    width: "0",
    height: "0",
    zIndex: "2147483646",
  });

  document.documentElement.appendChild(host);

  const shadowRoot = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = styles;
  shadowRoot.appendChild(style);

  const mountNode = document.createElement("div");
  shadowRoot.appendChild(mountNode);

  render(<App hostElement={host} />, mountNode);

  const glassHost = document.createElement("div");
  glassHost.setAttribute("data-webui-glass-host", "1");

  const glassStyle = document.createElement("style");
  glassStyle.textContent = styles;
  glassHost.appendChild(glassStyle);

  const glassMountNode = document.createElement("div");
  glassHost.appendChild(glassMountNode);
  document.documentElement.appendChild(glassHost);

  render(<GlassDebugControls />, glassMountNode);

}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
} else {
  bootstrap();
}
