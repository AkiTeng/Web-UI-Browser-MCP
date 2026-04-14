const JSON_RPC_VERSION = "2.0";

function encodeMessage(message) {
  const body = Buffer.from(JSON.stringify(message), "utf8");
  const header = Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, "utf8");
  return Buffer.concat([header, body]);
}

export class McpProtocolServer {
  constructor({ onRequest, onNotification, logger = console }) {
    this.onRequest = onRequest;
    this.onNotification = onNotification;
    this.logger = logger;
    this.buffer = Buffer.alloc(0);
  }

  listen() {
    process.stdin.on("data", (chunk) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.#drain();
    });
    process.stdin.resume();
  }

  sendResponse(id, result) {
    process.stdout.write(
      encodeMessage({
        jsonrpc: JSON_RPC_VERSION,
        id,
        result,
      }),
    );
  }

  sendError(id, code, message, data) {
    process.stdout.write(
      encodeMessage({
        jsonrpc: JSON_RPC_VERSION,
        id,
        error: { code, message, data },
      }),
    );
  }

  sendNotification(method, params = {}) {
    process.stdout.write(
      encodeMessage({
        jsonrpc: JSON_RPC_VERSION,
        method,
        params,
      }),
    );
  }

  async #dispatch(message) {
    try {
      if (message.id !== undefined) {
        const result = await this.onRequest(message);
        this.sendResponse(message.id, result);
        return;
      }

      if (message.method && this.onNotification) {
        await this.onNotification(message);
      }
    } catch (error) {
      if (message.id !== undefined) {
        this.sendError(
          message.id,
          -32000,
          error instanceof Error ? error.message : String(error),
          error?.stack ? { stack: error.stack } : undefined,
        );
      } else {
        this.logger.error(error);
      }
    }
  }

  #drain() {
    while (true) {
      const headerEnd = this.buffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) {
        return;
      }

      const headerText = this.buffer.slice(0, headerEnd).toString("utf8");
      const lengthMatch = /Content-Length:\s*(\d+)/i.exec(headerText);
      if (!lengthMatch) {
        throw new Error("Missing Content-Length header");
      }

      const bodyLength = Number(lengthMatch[1]);
      const totalLength = headerEnd + 4 + bodyLength;
      if (this.buffer.length < totalLength) {
        return;
      }

      const body = this.buffer
        .slice(headerEnd + 4, totalLength)
        .toString("utf8");
      this.buffer = this.buffer.slice(totalLength);

      const message = JSON.parse(body);
      void this.#dispatch(message);
    }
  }
}

