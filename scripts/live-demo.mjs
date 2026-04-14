import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";

const rootDir = process.cwd();
const demoDir = path.join(rootDir, "demo");
const serverPath = path.join(rootDir, "src", "server.js");

function contentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".js") return "application/javascript; charset=utf-8";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".svg") return "image/svg+xml";
  return "application/octet-stream";
}

function startStaticServer() {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      let filePath = path.join(demoDir, decodeURIComponent(url.pathname));
      if (url.pathname === "/") {
        filePath = path.join(demoDir, "index.html");
      }

      const normalized = path.normalize(filePath);
      if (!normalized.startsWith(demoDir)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }

      const body = await fs.readFile(normalized);
      res.writeHead(200, { "content-type": contentType(normalized) });
      res.end(body);
    } catch (error) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end(`Not Found: ${error.message}`);
    }
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve(server);
    });
  });
}

function frameMessage(message) {
  const body = Buffer.from(JSON.stringify(message), "utf8");
  return Buffer.from(`Content-Length: ${body.length}\r\n\r\n${body.toString("utf8")}`);
}

function createMcpClient(child) {
  let buffer = Buffer.alloc(0);
  const pending = new Map();

  child.stdout.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (true) {
      const headerEnd = buffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) break;
      const headerText = buffer.slice(0, headerEnd).toString("utf8");
      const length = Number(/Content-Length:\s*(\d+)/i.exec(headerText)?.[1]);
      const total = headerEnd + 4 + length;
      if (buffer.length < total) break;
      const body = buffer.slice(headerEnd + 4, total).toString("utf8");
      buffer = buffer.slice(total);
      const message = JSON.parse(body);
      if (message.id && pending.has(message.id)) {
        pending.get(message.id)(message);
        pending.delete(message.id);
      }
    }
  });

  return {
    async request(id, method, params = {}) {
      child.stdin.write(
        frameMessage({
          jsonrpc: "2.0",
          id,
          method,
          params,
        }),
      );
      const response = await new Promise((resolve) => pending.set(id, resolve));
      if (response.error) {
        throw new Error(response.error.message || "MCP request failed");
      }
      return response.result;
    },
    async toolCall(id, name, args = {}) {
      const result = await this.request(id, "tools/call", {
        name,
        arguments: args,
      });
      return result.structuredContent;
    },
    notify(method, params = {}) {
      child.stdin.write(
        frameMessage({
          jsonrpc: "2.0",
          method,
          params,
        }),
      );
    },
  };
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const staticServer = await startStaticServer();
const address = staticServer.address();
const port = address.port;
const demoUrl = `http://127.0.0.1:${port}/`;

const child = spawn("node", [serverPath], {
  cwd: rootDir,
  stdio: ["pipe", "pipe", "inherit"],
});

const client = createMcpClient(child);

try {
  await client.request(1, "initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: {
      name: "live-demo",
      version: "0.1.0",
    },
  });
  client.notify("notifications/initialized", {});

  const started = await client.toolCall(2, "session.start", {
    url: demoUrl,
    allowedDomains: ["127.0.0.1", "localhost"],
    profileName: "live-demo-profile",
    readOnly: true,
  });

  console.log("Session started:", started.url);

  await client.toolCall(3, "component.select", {
    selector: ".product-card",
  });

  const inspect = await client.toolCall(4, "component.inspect", {});
  const assets = await client.toolCall(5, "component.assets", {});
  const runtime = await client.toolCall(6, "runtime.detect", {});
  await client.toolCall(7, "trace.start", {});
  await client.toolCall(8, "action.run", {
    kind: "click",
    selector: "#load-details-button",
    confirmation: "ALLOW_INTERACTION",
  });
  await delay(1200);
  const trace = await client.toolCall(9, "trace.stop", {});
  const summary = await client.toolCall(10, "export.summary", {
    copy: false,
  });
  const zip = await client.toolCall(11, "export.zip", {});
  await client.toolCall(12, "session.stop", {});

  console.log("Inspect:", inspect);
  console.log("Assets:", assets);
  console.log("Runtime:", runtime);
  console.log("Trace:", trace);
  console.log("Summary:", summary);
  console.log("Zip:", zip);
} finally {
  child.kill("SIGTERM");
  await new Promise((resolve) => staticServer.close(resolve));
}

