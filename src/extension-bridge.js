import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { ensureDir, writeJson } from "./utils.js";

export const EXTENSION_BRIDGE_PORT = 48231;
export const EXTENSION_BRIDGE_RELATIVE_STATE_PATH = path.join(
  ".runtime",
  "extension-bridge",
  "latest-state.json",
);

const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,OPTIONS",
  "access-control-allow-headers": "content-type",
};

function readRequestBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on("data", (chunk) => {
      chunks.push(chunk);
    });
    request.on("end", () => {
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
    request.on("error", reject);
  });
}

export async function startExtensionBridge({ baseDir, port = EXTENSION_BRIDGE_PORT } = {}) {
  const bridgeDir = path.join(baseDir, ".runtime", "extension-bridge");
  const statePath = path.join(bridgeDir, "latest-state.json");
  await ensureDir(bridgeDir);

  let latestState = null;

  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url || "/", `http://127.0.0.1:${port}`);

      if (request.method === "OPTIONS") {
        response.writeHead(204, CORS_HEADERS);
        response.end();
        return;
      }

      if (request.method === "GET" && url.pathname === "/health") {
        response.writeHead(200, {
          ...CORS_HEADERS,
          "content-type": "application/json; charset=utf-8",
        });
        response.end(JSON.stringify({ ok: true, statePath, hasState: Boolean(latestState) }));
        return;
      }

      if (request.method === "GET" && url.pathname === "/state") {
        response.writeHead(200, {
          ...CORS_HEADERS,
          "content-type": "application/json; charset=utf-8",
        });
        response.end(
          JSON.stringify({
            ok: true,
            statePath,
            payload: latestState,
          }),
        );
        return;
      }

      if (request.method === "POST" && url.pathname === "/state") {
        const rawBody = await readRequestBody(request);
        latestState = JSON.parse(rawBody || "{}");
        await writeJson(statePath, latestState);

        response.writeHead(200, {
          ...CORS_HEADERS,
          "content-type": "application/json; charset=utf-8",
        });
        response.end(
          JSON.stringify({
            ok: true,
            statePath,
          }),
        );
        return;
      }

      response.writeHead(404, {
        ...CORS_HEADERS,
        "content-type": "application/json; charset=utf-8",
      });
      response.end(JSON.stringify({ ok: false, error: "Not found" }));
    } catch (error) {
      response.writeHead(500, {
        ...CORS_HEADERS,
        "content-type": "application/json; charset=utf-8",
      });
      response.end(
        JSON.stringify({
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", (error) => {
      if (error.code === "EADDRINUSE") {
        resolve();
        return;
      }
      reject(error);
    });

    server.listen(port, "127.0.0.1", () => {
      resolve();
    });
  });

  return {
    port,
    statePath,
    close: () =>
      new Promise((resolve) => {
        if (!server.listening) {
          resolve();
          return;
        }
        server.close(() => resolve());
      }),
  };
}

export async function readExtensionBridgeState(baseDir) {
  const statePath = path.join(baseDir, EXTENSION_BRIDGE_RELATIVE_STATE_PATH);
  const raw = await fs.readFile(statePath, "utf8");
  return {
    statePath,
    payload: JSON.parse(raw),
  };
}
