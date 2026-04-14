import { ChromeAuditSession } from "./chrome-session.js";
import { readExtensionBridgeState, startExtensionBridge } from "./extension-bridge.js";
import { McpProtocolServer } from "./mcp-protocol.js";

const SERVER_INFO = {
  name: "web-ui-browser-mcp",
  version: "0.1.0",
};

let currentSession = null;
let extensionBridge = null;

function successResult(payload) {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(payload, null, 2),
      },
    ],
    structuredContent: payload,
    isError: false,
  };
}

function toolSchema() {
  return [
    {
      name: "extension.state",
      description:
        "Read the latest Chrome extension bridge state, including the last selected page, theme, and component summary.",
      inputSchema: {
        type: "object",
        properties: {},
      },
    },
    {
      name: "session.start",
      description:
        "Launch a dedicated Chrome profile for an allowed authenticated site and connect CDP.",
      inputSchema: {
        type: "object",
        properties: {
          url: { type: "string" },
          allowedDomains: { type: "array", items: { type: "string" } },
          chromePath: { type: "string" },
          profileName: { type: "string" },
          readOnly: { type: "boolean" },
          outputDir: { type: "string" },
        },
        required: ["url", "allowedDomains"],
      },
    },
    {
      name: "session.status",
      description: "Return current session state, page info, selection state, and report paths.",
      inputSchema: {
        type: "object",
        properties: {},
      },
    },
    {
      name: "session.stop",
      description: "Close the current Chrome debugging session.",
      inputSchema: {
        type: "object",
        properties: {},
      },
    },
    {
      name: "picker.enable",
      description: "Enable in-page mouse picker and wait for a selected component.",
      inputSchema: {
        type: "object",
        properties: {
          timeoutMs: { type: "number" },
        },
      },
    },
    {
      name: "component.select",
      description: "Select a component by CSS selector without using the interactive picker.",
      inputSchema: {
        type: "object",
        properties: {
          selector: { type: "string" },
        },
        required: ["selector"],
      },
    },
    {
      name: "component.inspect",
      description:
        "Capture the selected component's DOM, computed styles, matched CSS rules, box model, and screenshot.",
      inputSchema: {
        type: "object",
        properties: {},
      },
    },
    {
      name: "component.assets",
      description:
        "Collect and download the selected component's referenced images, icons, CSS files, and inline SVGs.",
      inputSchema: {
        type: "object",
        properties: {
          maxAssets: { type: "number" },
        },
      },
    },
    {
      name: "runtime.detect",
      description:
        "Detect framework heuristics and download current-page bundles and source maps exposed to the browser.",
      inputSchema: {
        type: "object",
        properties: {
          maxScripts: { type: "number" },
          downloadSources: { type: "boolean" },
        },
      },
    },
    {
      name: "trace.start",
      description:
        "Start DOM, network, console, route, fetch, XHR, click, and input tracing on the current page.",
      inputSchema: {
        type: "object",
        properties: {},
      },
    },
    {
      name: "trace.stop",
      description: "Stop tracing and write trace artifacts to the report directory.",
      inputSchema: {
        type: "object",
        properties: {},
      },
    },
    {
      name: "action.run",
      description:
        'Run a page interaction on the current page. Requires confirmation: "ALLOW_INTERACTION" in read-only sessions.',
      inputSchema: {
        type: "object",
        properties: {
          kind: {
            type: "string",
            enum: ["click", "type", "input", "press"],
          },
          selector: { type: "string" },
          useSelected: { type: "boolean" },
          text: { type: "string" },
          key: { type: "string" },
          confirmation: { type: "string" },
        },
        required: ["kind"],
      },
    },
    {
      name: "export.summary",
      description: "Write a markdown summary and optionally copy it to the system clipboard.",
      inputSchema: {
        type: "object",
        properties: {
          copy: { type: "boolean" },
        },
      },
    },
    {
      name: "export.zip",
      description: "Zip the current report directory.",
      inputSchema: {
        type: "object",
        properties: {},
      },
    },
  ];
}

function ensureSession() {
  if (!currentSession) {
    throw new Error("No active session. Run session.start first.");
  }
  return currentSession;
}

async function handleToolCall(name, args) {
  switch (name) {
    case "extension.state":
      return readExtensionBridgeState(process.cwd());
    case "session.start": {
      if (currentSession) {
        await currentSession.stop();
      }
      currentSession = await ChromeAuditSession.launch({
        ...args,
        baseDir: process.cwd(),
      });
      return currentSession.status();
    }
    case "session.status":
      return ensureSession().status();
    case "session.stop": {
      const session = ensureSession();
      await session.stop();
      currentSession = null;
      return { stopped: true };
    }
    case "picker.enable":
      return ensureSession().enablePicker(args || {});
    case "component.select":
      return ensureSession().selectComponentBySelector(args?.selector);
    case "component.inspect":
      return ensureSession().inspectSelectedComponent();
    case "component.assets":
      return ensureSession().collectComponentAssets(args || {});
    case "runtime.detect":
      return ensureSession().detectRuntime(args || {});
    case "trace.start":
      return ensureSession().startTrace();
    case "trace.stop":
      return ensureSession().stopTrace();
    case "action.run":
      return ensureSession().runAction(args || {});
    case "export.summary":
      return ensureSession().exportSummary(args || {});
    case "export.zip":
      return ensureSession().exportZip();
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

const server = new McpProtocolServer({
  async onRequest(message) {
    switch (message.method) {
      case "initialize":
        return {
          protocolVersion: message.params?.protocolVersion || "2024-11-05",
          capabilities: {
            tools: {
              listChanged: false,
            },
          },
          serverInfo: SERVER_INFO,
        };
      case "tools/list":
        return {
          tools: toolSchema(),
        };
      case "tools/call": {
        const name = message.params?.name;
        const args = message.params?.arguments || {};
        const payload = await handleToolCall(name, args);
        return successResult(payload);
      }
      case "ping":
        return {};
      default:
        throw new Error(`Unsupported method: ${message.method}`);
    }
  },
  async onNotification() {},
});

startExtensionBridge({
  baseDir: process.cwd(),
})
  .then((bridge) => {
    extensionBridge = bridge;
  })
  .catch((error) => {
    process.stderr.write(
      `Failed to start extension bridge: ${error instanceof Error ? error.message : String(error)}\n`,
    );
  });

server.listen();

process.on("exit", () => {
  void extensionBridge?.close?.();
});
