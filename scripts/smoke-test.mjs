import { spawn } from "node:child_process";
import path from "node:path";

const serverPath = path.join(process.cwd(), "src", "server.js");

function frameMessage(message) {
  const body = Buffer.from(JSON.stringify(message), "utf8");
  return Buffer.from(`Content-Length: ${body.length}\r\n\r\n${body.toString("utf8")}`);
}

function createClient(child) {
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
    request(id, method, params = {}) {
      return new Promise((resolve) => {
        pending.set(id, resolve);
        child.stdin.write(
          frameMessage({
            jsonrpc: "2.0",
            id,
            method,
            params,
          }),
        );
      });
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

const child = spawn("node", [serverPath], {
  cwd: process.cwd(),
  stdio: ["pipe", "pipe", "inherit"],
});

const client = createClient(child);

const init = await client.request(1, "initialize", {
  protocolVersion: "2024-11-05",
  capabilities: {},
  clientInfo: {
    name: "smoke-test",
    version: "0.1.0",
  },
});

client.notify("notifications/initialized", {});

const tools = await client.request(2, "tools/list", {});
child.kill("SIGTERM");

if (!init.result?.serverInfo?.name) {
  throw new Error("initialize response missing serverInfo");
}

if (!Array.isArray(tools.result?.tools) || tools.result.tools.length < 5) {
  throw new Error("tools/list returned an unexpected tool list");
}

console.log("Smoke test passed");

