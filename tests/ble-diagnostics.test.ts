import { describe, expect, it } from "vitest";
import {
  BLE_DIAG_LIMIT,
  bleDiagnosticLog,
  clearBleDiagnostics,
  listenCommandAllowed,
  logBle,
  reloadBleDiagnosticsFromStore,
} from "../src/lib/bluetooth";
import { GcodeSession } from "../src/lib/session";
import type { BytePort } from "../src/lib/bytes";

class MemoryStorage {
  private readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

if (typeof globalThis.localStorage === "undefined") {
  Object.defineProperty(globalThis, "localStorage", { value: new MemoryStorage() });
}

describe("Bluetooth diagnostics", () => {
  it("keeps the last 2000 log lines in local storage and can clear them", () => {
    clearBleDiagnostics();
    for (let index = 0; index < BLE_DIAG_LIMIT + 5; index++) logBle(`line ${index}`);
    const saved = JSON.parse(localStorage.getItem("huenit-ble-log") || "[]") as string[];
    expect(saved).toHaveLength(BLE_DIAG_LIMIT);
    expect(saved[0]).toContain("line 5");
    expect(bleDiagnosticLog()).toContain(`line ${BLE_DIAG_LIMIT + 4}`);
    expect(bleDiagnosticLog()).not.toContain("line 0\n");
    reloadBleDiagnosticsFromStore();
    expect(bleDiagnosticLog()).toContain(`line ${BLE_DIAG_LIMIT + 4}`);
    clearBleDiagnostics();
    expect(bleDiagnosticLog()).toBe("");
    expect(localStorage.getItem("huenit-ble-log")).toBeNull();
    reloadBleDiagnosticsFromStore();
    expect(bleDiagnosticLog()).toBe("");
  });

  it("allows only M115 from Listen", () => {
    expect(listenCommandAllowed("M115")).toBe(true);
    expect(listenCommandAllowed(" m115 ")).toBe(true);
    expect(listenCommandAllowed("G1 Y-10 F85")).toBe(false);
    expect(listenCommandAllowed("G28")).toBe(false);
    expect(listenCommandAllowed("M1008 A3")).toBe(false);
  });

  it("reassembles a reply split across notifications and logs an unexpected line", async () => {
    const listeners: Array<(chunk: Uint8Array) => void> = [];
    const port: BytePort = {
      async write() {},
      async start(onChunk) {
        listeners.push(onChunk);
      },
      async close() {},
    };
    const seen: string[] = [];
    const session = new GcodeSession({ onLog: (entry) => seen.push(`${entry.kind}:${entry.text}`) });
    await session.attach(port);
    const push = (text: string) => listeners[0]!(new TextEncoder().encode(text));
    push("o");
    push("k\r");
    push("\n");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(seen).toContain("rx:ok");
    push("X:0.00 Y:180.00 Z:30.00\n");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(seen.some((line) => line.includes("Y:180.00"))).toBe(true);
    push("X:1.00 Y:170");
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(seen.some((line) => line.includes("Y:170"))).toBe(false);
    push(".00 Z:30.00\n");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(seen.some((line) => line.includes("Y:170.00"))).toBe(true);
    await session.detach();
  });
});
