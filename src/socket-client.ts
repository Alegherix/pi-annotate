import * as net from "node:net";
import * as fs from "node:fs";
import type { AnnotationResult } from "../types.js";

const SOCKET_PATH = "/tmp/pi-annotate.sock";
const TOKEN_PATH = "/tmp/pi-annotate.token";
const MAX_SOCKET_BUFFER = 32 * 1024 * 1024;

export class SocketClient {
  private socket: net.Socket | null = null;
  private pendingRequests = new Map<number, (r: AnnotationResult) => void>();
  private dataBuffer = "";
  private authToken: string | null = null;

  async connect(): Promise<void> {
    if (this.socket && !this.socket.destroyed) return;

    try {
      this.authToken = fs.readFileSync(TOKEN_PATH, "utf8").trim();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`Failed to read auth token at ${TOKEN_PATH}: ${msg}`);
    }

    await new Promise<void>((resolve, reject) => {
      this.socket = net.createConnection(SOCKET_PATH);
      this.socket.once("connect", () => {
        this.send({ type: "AUTH", token: this.authToken });
        resolve();
      });
      this.socket.once("error", reject);
      this.socket.on("data", (data: Buffer) => this.onData(data));
      this.socket.on("close", () => this.onClose());
    });
  }

  private onData(data: Buffer) {
    this.dataBuffer += data.toString();
    if (this.dataBuffer.length > MAX_SOCKET_BUFFER) {
      this.socket?.destroy();
      this.dataBuffer = "";
      return;
    }
    const lines = this.dataBuffer.split("\n");
    this.dataBuffer = lines.pop() || "";
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line);
        this.handleMessage(msg);
      } catch {
        // ignore parse errors on partial frames
      }
    }
  }

  private onClose() {
    this.socket = null;
    this.authToken = null;
    this.dataBuffer = "";
    const cancelled: AnnotationResult = {
      success: false,
      cancelled: true,
      reason: "connection_lost",
      elements: [],
      url: "",
      viewport: { width: 0, height: 0 },
    };
    for (const [, resolve] of this.pendingRequests) resolve(cancelled);
    this.pendingRequests.clear();
  }

  private handleMessage(msg: unknown) {
    if (!msg || typeof msg !== "object") return;
    const m = msg as Record<string, unknown>;
    if (typeof m["type"] !== "string") return;
    const requestId = typeof m["requestId"] === "number" ? m["requestId"] : null;

    if (m["type"] === "SESSION_REPLACED") {
      const reason = typeof m["reason"] === "string" ? m["reason"] : "Session replaced by another terminal";
      for (const [, resolve] of this.pendingRequests) {
        resolve({ success: false, cancelled: true, reason, elements: [], url: "", viewport: { width: 0, height: 0 } });
      }
      this.pendingRequests.clear();
      this.socket = null;
      this.dataBuffer = "";
      return;
    }

    if (m["type"] === "ANNOTATIONS_COMPLETE" && requestId !== null) {
      const resolve = this.pendingRequests.get(requestId);
      if (!resolve) return;
      this.pendingRequests.delete(requestId);
      resolve(m["result"] as AnnotationResult);
      return;
    }

    if (m["type"] === "CANCEL" && requestId !== null) {
      const resolve = this.pendingRequests.get(requestId);
      if (!resolve) return;
      this.pendingRequests.delete(requestId);
      resolve({
        success: false,
        cancelled: true,
        reason: typeof m["reason"] === "string" ? m["reason"] : "user",
        elements: [],
        url: "",
        viewport: { width: 0, height: 0 },
      });
    }
  }

  private send(msg: object) {
    if (this.socket && !this.socket.destroyed) {
      this.socket.write(JSON.stringify(msg) + "\n");
    }
  }

  annotate(url: string | undefined, timeoutSec: number, signal?: AbortSignal): Promise<AnnotationResult> {
    const requestId = Date.now();
    return new Promise((resolve) => {
      let timeoutId: NodeJS.Timeout | null = null;
      const cleanup = () => {
        if (timeoutId) clearTimeout(timeoutId);
        this.pendingRequests.delete(requestId);
        signal?.removeEventListener("abort", onAbort);
      };
      const onAbort = () => {
        cleanup();
        this.send({ type: "CANCEL", requestId, reason: "aborted" });
        resolve({ success: false, cancelled: true, reason: "aborted", elements: [], url: "", viewport: { width: 0, height: 0 } });
      };
      if (signal?.aborted) {
        resolve({ success: false, cancelled: true, reason: "aborted", elements: [], url: "", viewport: { width: 0, height: 0 } });
        return;
      }
      signal?.addEventListener("abort", onAbort);

      this.pendingRequests.set(requestId, (result) => {
        cleanup();
        resolve(result);
      });

      timeoutId = setTimeout(() => {
        cleanup();
        this.send({ type: "CANCEL", requestId, reason: "timeout" });
        resolve({ success: false, cancelled: true, reason: "timeout", elements: [], url: "", viewport: { width: 0, height: 0 } });
      }, timeoutSec * 1000);

      this.send({ type: "START_ANNOTATION", requestId, url });
    });
  }
}
