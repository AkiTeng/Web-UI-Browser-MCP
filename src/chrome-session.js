import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {
  buildActionScript,
  buildFrameworkDetectionScript,
  buildPickerInstallScript,
  buildSelectBySelectorScript,
  buildSelectedAssetManifestScript,
  buildSelectedComponentSnapshotScript,
  buildTraceStartScript,
  buildTraceStopScript,
  SELECTED_ATTR,
} from "./browser-scripts.js";
import { CdpClient } from "./cdp-client.js";
import { buildSummary, copyToClipboard, writeSummary, zipDirectory } from "./reporting.js";
import {
  contentTypeToExtension,
  ensureDir,
  fileNameFromUrl,
  isAllowedDomain,
  parseDataUrl,
  redactHeaders,
  resolveUrl,
  sanitizeFileSegment,
  sleep,
  stripLargeText,
  timestampId,
  uniqueBy,
  writeJson,
  writeText,
} from "./utils.js";

const BRIDGE_NAME = "__webUiMcpBridge";
const DEFAULT_CHROME_PATHS = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
];

async function findChromeBinary(explicitPath) {
  if (explicitPath) {
    return explicitPath;
  }

  for (const candidate of DEFAULT_CHROME_PATHS) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {}
  }

  throw new Error("Chrome binary not found. Pass chromePath explicitly.");
}

async function waitForDevToolsPort(profileDir, timeoutMs = 15000) {
  const devToolsPath = path.join(profileDir, "DevToolsActivePort");
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    try {
      const content = await fs.readFile(devToolsPath, "utf8");
      const [port] = content.split(/\r?\n/).filter(Boolean);
      if (port) {
        return Number(port);
      }
    } catch {}
    await sleep(200);
  }

  throw new Error("Timed out waiting for Chrome DevToolsActivePort");
}

async function discoverPageDebuggerUrl(port, preferredUrl, timeoutMs = 15000) {
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      const pages = await response.json();
      const pageTargets = pages.filter((target) => target.type === "page");
      if (pageTargets.length) {
        const matching = preferredUrl
          ? pageTargets.find((target) => target.url === preferredUrl)
          : null;
        const chosen =
          matching ||
          pageTargets.find((target) => !target.url.startsWith("chrome://")) ||
          pageTargets[0];
        if (chosen?.webSocketDebuggerUrl) {
          return chosen.webSocketDebuggerUrl;
        }
      }
    } catch {}
    await sleep(250);
  }

  throw new Error("Timed out discovering page debugger URL");
}

function cookieHeaderFromCookies(cookies) {
  return cookies
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join("; ");
}

async function writeBinary(filePath, buffer) {
  await ensureDir(path.dirname(filePath));
  await fs.writeFile(filePath, buffer);
}

export class ChromeAuditSession {
  static async launch(options = {}) {
    const session = new ChromeAuditSession(options);
    await session.init();
    return session;
  }

  constructor({
    url,
    allowedDomains,
    chromePath,
    profileName = "company-ui-audit",
    readOnly = true,
    baseDir = process.cwd(),
    outputDir,
  }) {
    if (!url) {
      throw new Error("session.start requires a url");
    }
    if (!Array.isArray(allowedDomains) || !allowedDomains.length) {
      throw new Error("session.start requires allowedDomains");
    }

    this.url = url;
    this.allowedDomains = allowedDomains;
    this.chromePath = chromePath;
    this.profileName = sanitizeFileSegment(profileName, "company-ui-audit");
    this.readOnly = readOnly !== false;
    this.baseDir = baseDir;
    this.outputDir = outputDir || path.join(os.homedir(), "Downloads", "Web UI Browser MCP");

    this.chromeProcess = null;
    this.debugPort = null;
    this.cdp = null;
    this.pageInfo = null;
    this.selectedComponent = null;
    this.pendingPicker = null;
    this.scriptCatalog = new Map();
    this.networkEntries = new Map();
    this.trace = {
      active: false,
      bridgeEvents: [],
      console: [],
      frameNavigations: [],
      actions: [],
    };
    this.latestArtifacts = {};
  }

  async init() {
    this.chromePath = await findChromeBinary(this.chromePath);
    this.profileDir = path.join(this.baseDir, ".profiles", this.profileName);
    this.reportDir = path.join(this.outputDir, `run-${timestampId()}`);
    await ensureDir(this.profileDir);
    await ensureDir(this.reportDir);

    const args = [
      `--user-data-dir=${this.profileDir}`,
      "--remote-debugging-port=0",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
      "--disable-component-update",
      "--disable-sync",
      "--new-window",
      this.url,
    ];

    this.chromeProcess = spawn(this.chromePath, args, {
      stdio: "ignore",
    });

    this.debugPort = await waitForDevToolsPort(this.profileDir);
    const wsUrl = await discoverPageDebuggerUrl(this.debugPort, this.url);
    this.cdp = new CdpClient(wsUrl);
    await this.cdp.connect();

    this.cdp.on("Runtime.bindingCalled", (params) => this.#handleBindingCalled(params));
    this.cdp.on("Debugger.scriptParsed", (params) => this.#handleScriptParsed(params));
    this.cdp.on("Network.requestWillBeSent", (params) => this.#handleRequest(params));
    this.cdp.on("Network.responseReceived", (params) => this.#handleResponse(params));
    this.cdp.on("Network.loadingFinished", (params) => this.#handleLoadingFinished(params));
    this.cdp.on("Runtime.consoleAPICalled", (params) => this.#handleConsole(params));
    this.cdp.on("Page.frameNavigated", (params) => this.#handleFrameNavigated(params));

    await this.cdp.send("Page.enable");
    await this.cdp.send("Runtime.enable");
    await this.cdp.send("Network.enable", {
      maxTotalBufferSize: 1024 * 1024 * 64,
      maxResourceBufferSize: 1024 * 1024 * 8,
    });
    await this.cdp.send("DOM.enable");
    await this.cdp.send("CSS.enable");
    await this.cdp.send("Debugger.enable");
    await this.cdp.send("Page.setBypassCSP", { enabled: true });

    try {
      await this.cdp.send("Runtime.addBinding", { name: BRIDGE_NAME });
    } catch {}

    await this.waitForPageReady();
    this.pageInfo = await this.getPageInfo();

    if (!isAllowedDomain(this.pageInfo.url, this.allowedDomains)) {
      throw new Error(
        `Current page ${this.pageInfo.url} is not in allowedDomains ${this.allowedDomains.join(", ")}`,
      );
    }
  }

  async waitForPageReady(timeoutMs = 20000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      try {
        const pageInfo = await this.getPageInfo();
        if (pageInfo.readyState === "complete" || pageInfo.readyState === "interactive") {
          return pageInfo;
        }
      } catch {}
      await sleep(250);
    }
    throw new Error("Timed out waiting for page ready state");
  }

  async getPageInfo() {
    return this.evaluate(`
      ({
        url: location.href,
        title: document.title,
        readyState: document.readyState
      })
    `);
  }

  async assertAllowedPage() {
    this.pageInfo = await this.getPageInfo();
    if (!isAllowedDomain(this.pageInfo.url, this.allowedDomains)) {
      throw new Error(`Blocked because ${this.pageInfo.url} is outside allowedDomains`);
    }
    return this.pageInfo;
  }

  async evaluate(expression, { awaitPromise = true, returnByValue = true } = {}) {
    const result = await this.cdp.send("Runtime.evaluate", {
      expression,
      awaitPromise,
      returnByValue,
      userGesture: true,
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.text || "Runtime.evaluate failed");
    }
    return returnByValue ? result.result.value : result.result;
  }

  async enablePicker({ timeoutMs = 120000 } = {}) {
    await this.assertAllowedPage();
    await this.evaluate(buildPickerInstallScript(BRIDGE_NAME));

    const selection = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingPicker = null;
        reject(new Error("Timed out waiting for component selection"));
      }, timeoutMs);

      this.pendingPicker = {
        resolve: (payload) => {
          clearTimeout(timer);
          this.pendingPicker = null;
          resolve(payload);
        },
        reject,
      };
    });

    this.selectedComponent = selection;
    return selection;
  }

  async selectComponentBySelector(selector) {
    await this.assertAllowedPage();
    if (!selector) {
      throw new Error("component.select requires a selector");
    }
    const selection = await this.evaluate(buildSelectBySelectorScript(selector));
    if (selection?.error) {
      throw new Error(selection.error);
    }
    this.selectedComponent = selection;
    return selection;
  }

  async inspectSelectedComponent() {
    await this.assertAllowedPage();
    const snapshot = await this.evaluate(buildSelectedComponentSnapshotScript());
    if (snapshot?.error) {
      throw new Error(snapshot.error);
    }

    const componentDir = path.join(this.reportDir, "component");
    await ensureDir(componentDir);

    const documentNode = await this.cdp.send("DOM.getDocument", { depth: 0, pierce: true });
    const query = await this.cdp.send("DOM.querySelector", {
      nodeId: documentNode.root.nodeId,
      selector: `[${SELECTED_ATTR}="1"]`,
    });

    if (!query.nodeId) {
      throw new Error("Selected component marker disappeared from page");
    }

    const [boxModel, matchedStyles] = await Promise.all([
      this.cdp.send("DOM.getBoxModel", { nodeId: query.nodeId }).catch(() => null),
      this.cdp.send("CSS.getMatchedStylesForNode", { nodeId: query.nodeId }).catch(() => null),
    ]);

    const screenshotPath = path.join(componentDir, "component.png");
    await this.#captureComponentScreenshot(snapshot.rect, screenshotPath);

    await Promise.all([
      writeText(path.join(componentDir, "dom.html"), snapshot.outerHTML),
      writeJson(path.join(componentDir, "snapshot.json"), snapshot),
      writeJson(path.join(componentDir, "box-model.json"), boxModel),
      writeJson(path.join(componentDir, "matched-styles.json"), matchedStyles),
    ]);

    this.selectedComponent = {
      selector: snapshot.selector,
      tagName: snapshot.tagName,
      rect: snapshot.rect,
    };

    this.latestArtifacts.component = {
      dir: componentDir,
      screenshotPath,
      selector: snapshot.selector,
    };

    return {
      componentDir,
      screenshotPath,
      selector: snapshot.selector,
      descendantCount: snapshot.descendantCount,
    };
  }

  async collectComponentAssets({ maxAssets = 80 } = {}) {
    await this.assertAllowedPage();
    const manifest = await this.evaluate(buildSelectedAssetManifestScript());
    if (manifest?.error) {
      throw new Error(manifest.error);
    }

    const assetsDir = path.join(this.reportDir, "assets");
    const imagesDir = path.join(assetsDir, "images");
    const iconsDir = path.join(assetsDir, "icons");
    const stylesDir = path.join(assetsDir, "styles");
    await Promise.all([ensureDir(imagesDir), ensureDir(iconsDir), ensureDir(stylesDir)]);

    const urlItems = uniqueBy(
      manifest.urlItems
        .map((item) => ({
          ...item,
          resolvedUrl: resolveUrl(this.pageInfo.url, item.url),
        }))
        .filter((item) => item.resolvedUrl),
      (item) => `${item.kind}:${item.resolvedUrl}`,
    ).slice(0, maxAssets);

    const downloaded = [];
    for (const item of urlItems) {
      if (!isAllowedDomain(item.resolvedUrl, this.allowedDomains)) {
        downloaded.push({
          ...item,
          skipped: true,
          reason: "outside-allowed-domains",
        });
        continue;
      }

      const bucketDir =
        item.kind === "style-url" || item.kind === "source" ? imagesDir : imagesDir;
      const saved = await this.#downloadToFile(item.resolvedUrl, bucketDir);
      downloaded.push({
        ...item,
        ...saved,
      });
    }

    const inlineSvgFiles = [];
    for (const svg of manifest.inlineSvgs.slice(0, 40)) {
      const filePath = path.join(
        iconsDir,
        `${sanitizeFileSegment(svg.name, "inline-svg")}.svg`,
      );
      await writeText(filePath, svg.content);
      inlineSvgFiles.push({ ...svg, filePath });
    }

    const cssDownloads = [];
    for (const cssUrl of manifest.cssFiles.slice(0, 30)) {
      const resolved = resolveUrl(this.pageInfo.url, cssUrl);
      if (!resolved || !isAllowedDomain(resolved, this.allowedDomains)) {
        continue;
      }
      cssDownloads.push(await this.#downloadToFile(resolved, stylesDir));
    }

    const iconDownloads = [];
    for (const iconUrl of manifest.pageIcons.slice(0, 20)) {
      const resolved = resolveUrl(this.pageInfo.url, iconUrl);
      if (!resolved || !isAllowedDomain(resolved, this.allowedDomains)) {
        continue;
      }
      iconDownloads.push(await this.#downloadToFile(resolved, iconsDir));
    }

    const assetReport = {
      selector: manifest.selector,
      fontFamilies: manifest.fontFamilies,
      downloaded,
      inlineSvgFiles,
      cssDownloads,
      iconDownloads,
    };

    await writeJson(path.join(assetsDir, "manifest.json"), assetReport);

    this.latestArtifacts.assets = { dir: assetsDir };
    return {
      assetsDir,
      downloadedCount: downloaded.filter((item) => !item.skipped).length,
      inlineSvgCount: inlineSvgFiles.length,
      cssCount: cssDownloads.length,
      iconCount: iconDownloads.length,
    };
  }

  async detectRuntime({ maxScripts = 80, downloadSources = true } = {}) {
    await this.assertAllowedPage();
    const runtimeDir = path.join(this.reportDir, "runtime");
    const bundlesDir = path.join(runtimeDir, "bundles");
    const sourcemapsDir = path.join(runtimeDir, "sourcemaps");
    await Promise.all([ensureDir(runtimeDir), ensureDir(bundlesDir), ensureDir(sourcemapsDir)]);

    const detection = await this.evaluate(buildFrameworkDetectionScript());
    const scripts = Array.from(this.scriptCatalog.values())
      .filter((item) => item.url)
      .slice(0, maxScripts);

    const downloadedBundles = [];
    const downloadedSourceMaps = [];

    if (downloadSources) {
      for (const script of scripts) {
        if (!isAllowedDomain(script.url, this.allowedDomains)) {
          continue;
        }

        const bundleResult = await this.#downloadToFile(script.url, bundlesDir);
        downloadedBundles.push({
          url: script.url,
          sourceMapURL: script.sourceMapURL || null,
          ...bundleResult,
        });

        if (script.sourceMapURL) {
          const resolvedMap = resolveUrl(script.url, script.sourceMapURL);
          if (resolvedMap && isAllowedDomain(resolvedMap, this.allowedDomains)) {
            const mapResult = await this.#downloadToFile(resolvedMap, sourcemapsDir);
            downloadedSourceMaps.push({
              url: resolvedMap,
              sourceScript: script.url,
              ...mapResult,
            });
          }
        }
      }
    }

    await Promise.all([
      writeJson(path.join(runtimeDir, "framework.json"), detection),
      writeJson(path.join(runtimeDir, "scripts.json"), scripts),
      writeJson(path.join(runtimeDir, "downloads.json"), {
        bundles: downloadedBundles,
        sourcemaps: downloadedSourceMaps,
      }),
    ]);

    this.latestArtifacts.runtime = { dir: runtimeDir };
    return {
      runtimeDir,
      heuristics: detection.heuristics,
      bundleCount: downloadedBundles.length,
      sourceMapCount: downloadedSourceMaps.length,
    };
  }

  async startTrace() {
    await this.assertAllowedPage();
    this.trace.active = true;
    this.trace.bridgeEvents = [];
    this.trace.console = [];
    this.trace.frameNavigations = [];
    this.trace.actions = [];
    await this.evaluate(buildTraceStartScript(BRIDGE_NAME));
    return {
      traceActive: true,
      reportDir: path.join(this.reportDir, "trace"),
    };
  }

  async stopTrace() {
    const traceDir = path.join(this.reportDir, "trace");
    await ensureDir(traceDir);

    try {
      await this.evaluate(buildTraceStopScript());
    } catch {}

    const serializedNetwork = Array.from(this.networkEntries.values()).map((entry) => ({
      ...entry,
      requestHeaders: redactHeaders(entry.requestHeaders),
      responseHeaders: redactHeaders(entry.responseHeaders),
    }));

    await Promise.all([
      writeJson(path.join(traceDir, "bridge-events.json"), this.trace.bridgeEvents),
      writeJson(path.join(traceDir, "console.json"), this.trace.console),
      writeJson(path.join(traceDir, "frame-navigations.json"), this.trace.frameNavigations),
      writeJson(path.join(traceDir, "network.json"), serializedNetwork),
      writeJson(path.join(traceDir, "actions.json"), this.trace.actions),
    ]);

    this.trace.active = false;
    this.latestArtifacts.trace = { dir: traceDir };
    return {
      traceDir,
      bridgeEventCount: this.trace.bridgeEvents.length,
      networkEventCount: serializedNetwork.length,
      actionCount: this.trace.actions.length,
    };
  }

  async runAction(action = {}) {
    await this.assertAllowedPage();
    if (this.readOnly && action.confirmation !== "ALLOW_INTERACTION") {
      throw new Error(
        'Read-only session. Re-run with confirmation: "ALLOW_INTERACTION" after explicit approval.',
      );
    }

    const result = await this.evaluate(buildActionScript(action));
    this.trace.actions.push({
      timestamp: Date.now(),
      action: {
        kind: action.kind,
        selector: action.selector || null,
        useSelected: Boolean(action.useSelected),
      },
      result,
    });
    return result;
  }

  async exportSummary({ copy = true } = {}) {
    this.pageInfo = await this.getPageInfo();
    const summary = buildSummary(this);
    const summaryPath = await writeSummary(this.reportDir, summary);
    if (copy) {
      await copyToClipboard(summary);
    }
    return {
      summaryPath,
      copiedToClipboard: copy,
    };
  }

  async exportZip() {
    const zipPath = path.join(path.dirname(this.reportDir), `${path.basename(this.reportDir)}.zip`);
    await zipDirectory(this.reportDir, zipPath);
    return { zipPath };
  }

  async status() {
    this.pageInfo = await this.getPageInfo();
    return {
      url: this.pageInfo.url,
      title: this.pageInfo.title,
      readOnly: this.readOnly,
      allowedDomains: this.allowedDomains,
      profileDir: this.profileDir,
      reportDir: this.reportDir,
      selectedComponent: this.selectedComponent,
      traceActive: this.trace.active,
    };
  }

  async stop() {
    try {
      await this.cdp?.close();
    } catch {}

    if (this.chromeProcess && !this.chromeProcess.killed) {
      this.chromeProcess.kill("SIGTERM");
    }
  }

  async #captureComponentScreenshot(rect, screenshotPath) {
    const clip = {
      x: Math.max(0, rect.x),
      y: Math.max(0, rect.y),
      width: Math.max(1, rect.width),
      height: Math.max(1, rect.height),
      scale: 1,
    };

    const result = await this.cdp.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
      clip,
    });

    await writeBinary(screenshotPath, Buffer.from(result.data, "base64"));
  }

  async #downloadToFile(url, targetDir) {
    const dataUrl = parseDataUrl(url);
    if (dataUrl) {
      const fileName = `${timestampId()}-${Math.random().toString(16).slice(2, 8)}.${contentTypeToExtension(
        dataUrl.mimeType,
      )}`;
      const filePath = path.join(targetDir, fileName);
      await writeBinary(filePath, dataUrl.buffer);
      return { filePath, contentType: dataUrl.mimeType };
    }

    const cookieResult = await this.cdp.send("Network.getCookies", { urls: [url] }).catch(() => ({
      cookies: [],
    }));
    const headers = {};
    if (cookieResult.cookies?.length) {
      headers.cookie = cookieHeaderFromCookies(cookieResult.cookies);
    }

    const response = await fetch(url, {
      headers,
      redirect: "follow",
    });

    if (!response.ok) {
      throw new Error(`Failed to download ${url}: ${response.status}`);
    }

    const contentType = response.headers.get("content-type") || "application/octet-stream";
    const extension = contentTypeToExtension(contentType, "bin");
    const fileName = fileNameFromUrl(url, `download.${extension}`);
    const finalName = fileName.includes(".") ? fileName : `${fileName}.${extension}`;
    const filePath = path.join(targetDir, finalName);
    const buffer = Buffer.from(await response.arrayBuffer());
    await writeBinary(filePath, buffer);
    return { filePath, contentType, size: buffer.length };
  }

  #handleBindingCalled(params) {
    if (params.name !== BRIDGE_NAME) {
      return;
    }

    let event;
    try {
      event = JSON.parse(params.payload);
    } catch {
      return;
    }

    if (event.type === "picker:selected" && this.pendingPicker?.resolve) {
      this.pendingPicker.resolve(event.payload);
      return;
    }

    if (this.trace.active) {
      this.trace.bridgeEvents.push(event);
    }
  }

  #handleScriptParsed(params) {
    this.scriptCatalog.set(params.scriptId, {
      scriptId: params.scriptId,
      url: params.url || null,
      sourceMapURL: params.sourceMapURL || null,
      startLine: params.startLine,
      startColumn: params.startColumn,
      endLine: params.endLine,
      endColumn: params.endColumn,
      hash: params.hash,
      length: params.length,
    });
  }

  #handleRequest(params) {
    const entry = this.networkEntries.get(params.requestId) || {
      requestId: params.requestId,
    };
    entry.url = params.request?.url || entry.url;
    entry.method = params.request?.method || entry.method;
    entry.type = params.type || entry.type;
    entry.documentURL = params.documentURL || entry.documentURL;
    entry.requestHeaders = params.request?.headers || entry.requestHeaders || {};
    entry.timestamp = params.timestamp || entry.timestamp;
    this.networkEntries.set(params.requestId, entry);
  }

  #handleResponse(params) {
    const entry = this.networkEntries.get(params.requestId) || {
      requestId: params.requestId,
    };
    entry.url = params.response?.url || entry.url;
    entry.status = params.response?.status || entry.status;
    entry.mimeType = params.response?.mimeType || entry.mimeType;
    entry.remoteIPAddress = params.response?.remoteIPAddress || entry.remoteIPAddress;
    entry.responseHeaders = params.response?.headers || entry.responseHeaders || {};
    this.networkEntries.set(params.requestId, entry);
  }

  #handleLoadingFinished(params) {
    const entry = this.networkEntries.get(params.requestId) || {
      requestId: params.requestId,
    };
    entry.encodedDataLength = params.encodedDataLength;
    entry.finished = true;
    this.networkEntries.set(params.requestId, entry);
  }

  #handleConsole(params) {
    if (!this.trace.active) {
      return;
    }
    this.trace.console.push({
      type: params.type,
      args: params.args?.map((arg) => stripLargeText(arg.value ?? arg.description ?? "", 800)),
      executionContextId: params.executionContextId,
      timestamp: params.timestamp,
    });
  }

  #handleFrameNavigated(params) {
    if (!this.trace.active) {
      return;
    }
    this.trace.frameNavigations.push({
      id: params.frame?.id,
      url: params.frame?.url,
      name: params.frame?.name || null,
      timestamp: Date.now(),
    });
  }
}
