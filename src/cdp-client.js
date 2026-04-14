import { EventEmitter } from "node:events";

export class CdpClient extends EventEmitter {
  constructor(wsUrl) {
    super();
    this.wsUrl = wsUrl;
    this.socket = null;
    this.nextId = 0;
    this.pending = new Map();
  }

  async connect(timeoutMs = 10000) {
    if (this.socket) {
      return;
    }

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Timed out connecting to ${this.wsUrl}`));
      }, timeoutMs);

      const socket = new WebSocket(this.wsUrl);
      this.socket = socket;

      socket.addEventListener("open", () => {
        clearTimeout(timer);
        resolve();
      });

      socket.addEventListener("message", (event) => {
        this.#handleMessage(event.data);
      });

      socket.addEventListener("error", (event) => {
        clearTimeout(timer);
        reject(new Error(`WebSocket error: ${event.type}`));
      });

      socket.addEventListener("close", () => {
        for (const { reject: rejectPending } of this.pending.values()) {
          rejectPending(new Error("CDP socket closed"));
        }
        this.pending.clear();
        this.emit("close");
      });
    });
  }

  async send(method, params = {}) {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      throw new Error(`CDP socket is not open for ${method}`);
    }

    const id = ++this.nextId;
    const payload = JSON.stringify({ id, method, params });

    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(payload);
    });
  }

  async close() {
    if (!this.socket) {
      return;
    }
    this.socket.close();
    this.socket = null;
  }

  async waitForEvent(method, predicate = () => true, timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.off(method, onEvent);
        reject(new Error(`Timed out waiting for ${method}`));
      }, timeoutMs);

      const onEvent = (params) => {
        try {
          if (!predicate(params)) {
            return;
          }
          clearTimeout(timer);
          this.off(method, onEvent);
          resolve(params);
        } catch (error) {
          clearTimeout(timer);
          this.off(method, onEvent);
          reject(error);
        }
      };

      this.on(method, onEvent);
    });
  }

  #handleMessage(raw) {
    const message = JSON.parse(String(raw));
    if (message.id) {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      if (message.error) {
        pending.reject(
          new Error(message.error.message || `CDP error for ${message.id}`),
        );
      } else {
        pending.resolve(message.result);
      }
      return;
    }

    if (message.method) {
      this.emit(message.method, message.params);
    }
  }
}

