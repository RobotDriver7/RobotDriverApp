import { describe, expect, it } from "vitest";
import { parseGcode } from "../src/lib/gcode";
import {
  clearInterrupt,
  interruptSummary,
  loadInterrupt,
  loadInterruptCommands,
  safeResumePlan,
  saveInterrupt,
  saveInterruptCommands,
  ScreenWakeLock,
  splitLongLaserMoves,
  type InterruptRecord,
} from "../src/lib/job-guard";
import { noteBusy, noteWaitingUpdate, shouldActivateUpdate } from "../src/lib/app-update";
import { readFileSync } from "node:fs";

class Memory {
  private data = new Map<string, string>();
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

describe("job guard", () => {
  it("splits a long laser-on move and leaves the end point unchanged", () => {
    const commands = parseGcode("G90\nG0 X0 Y180\nM1601 S400\nG1 X20 Y180 F1200\nM1601 S0\n").commands;
    const split = splitLongLaserMoves(commands, 4);
    const moves = split.filter((item) => /^G1\b/.test(item.command));
    expect(moves.length).toBeGreaterThan(1);
    expect(moves.at(-1)?.command).toMatch(/X20\.00 Y180\.00/);
    expect(split.some((item) => item.command === "M1601 S0")).toBe(true);
    const travel = splitLongLaserMoves(parseGcode("G90\nG0 X0 Y180\nG0 X40 Y180\n").commands, 4);
    expect(travel.filter((item) => /^G0\b/.test(item.command))).toHaveLength(2);
  });

  it("resumes only from a laser-off point", () => {
    const commands = parseGcode([
      "G90",
      "G0 X0 Y180",
      "M1601 S400",
      "G1 X10 Y180",
      "M1601 S0",
      "G0 X12 Y180",
      "M1601 S400",
      "G1 X20 Y180",
    ].join("\n")).commands;
    const midBurn = safeResumePlan(commands, 4);
    expect(midBurn?.startIndex).toBe(2);
    expect(midBurn?.x).toBe(0);
    const afterOff = safeResumePlan(commands, 6);
    expect(afterOff?.startIndex).toBe(6);
    expect(afterOff?.x).toBe(12);
    expect(safeResumePlan(commands, 0)).toBeNull();
  });

  it("keeps an interrupt record and describes it without resuming", () => {
    const store = new Memory();
    const record: InterruptRecord = {
      kind: "burn",
      reason: "hidden",
      sent: 12,
      total: 80,
      percent: 15,
      pose: { x: 1.5, y: 190, z: 0 },
      laserOffSent: true,
      stopSent: true,
      at: 1,
    };
    saveInterrupt(store, record);
    expect(loadInterrupt(store)?.percent).toBe(15);
    expect(interruptSummary(record)).toMatch(/12 of 80 lines, 15%/);
    expect(interruptSummary(record)).toMatch(/Nothing will move/);
    expect(interruptSummary({ ...record, reason: "bluetooth" })).toMatch(/Bluetooth dropped/);
    saveInterruptCommands(store, ["G90", "M1601 S0"]);
    expect(loadInterruptCommands(store)).toEqual(["G90", "M1601 S0"]);
    clearInterrupt(store);
    expect(loadInterrupt(store)).toBeNull();
    expect(loadInterruptCommands(store)).toEqual([]);
  });

  it("releases the screen wake lock when the job ends", async () => {
    let released = 0;
    const lock = new ScreenWakeLock(async () => ({
      release: async () => {
        released += 1;
      },
    }));
    await lock.setWanted(true);
    expect(lock.holding).toBe(true);
    await lock.setWanted(false);
    expect(lock.holding).toBe(false);
    expect(released).toBe(1);
    await lock.setWanted(true);
    await lock.reacquireIfWanted();
    expect(lock.holding).toBe(true);
    await lock.setWanted(false);
    expect(released).toBe(2);
  });

  it("tells the operator the browser cannot guarantee a stop after close", () => {
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    const sheet = html.slice(html.indexOf('id="interrupt-sheet"'), html.indexOf('id="plug-sheet"'));
    const burnNote = html.slice(html.indexOf("The screen stays awake"), html.indexOf("The screen stays awake") + 420);
    expect(burnNote).toMatch(/cannot promise that command arrives/);
    expect(burnNote).toMatch(/no laser timeout this app can rely on/);
    expect(sheet).toMatch(/Job interrupted/);
    expect(sheet).not.toMatch(/M1601|M4100|HUENIT/);
    expect(burnNote).not.toMatch(/M1601|M4100|HUENIT/);
  });

  it("activates a waiting update only while idle", () => {
    let gate = { busy: true, waiting: false };
    gate = noteWaitingUpdate(gate);
    expect(shouldActivateUpdate(gate)).toBe(false);
    gate = noteBusy(gate, false);
    expect(shouldActivateUpdate(gate)).toBe(true);
  });

  it("does not activate a new service worker during install", () => {
    const source = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
    const install = source.slice(source.indexOf('addEventListener("install"'), source.indexOf('addEventListener("message"'));
    expect(source).toMatch(/SKIP_WAITING/);
    expect(install).not.toMatch(/skipWaiting/);
  });
});
