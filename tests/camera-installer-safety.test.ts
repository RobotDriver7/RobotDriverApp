import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cameraBootKeepsStock, cameraBootWithAutoLaunch } from "../src/lib/camera-boot";

const install = readFileSync(new URL("../src/lib/camera-install.ts", import.meta.url), "utf8");
const append = readFileSync(new URL("../public/camera/rd_boot_append.py", import.meta.url), "utf8");

describe("camera installer safety", () => {
  it("recognizes a launcher written before the saved stock boot", () => {
    const stock = "from machine import UART\nrepl = UART.repl_uart()\n";
    const boot = cameraBootWithAutoLaunch(stock, append);
    expect(boot.startsWith(stock.trim())).toBe(false);
    expect(cameraBootKeepsStock(boot, stock)).toBe(true);
    expect(cameraBootKeepsStock(stock, stock)).toBe(false);
    expect(install).toMatch(/cameraBootKeepsStock/);
    expect(install).not.toMatch(/liveBoot\.startsWith\(original\.bootText/);
  });

  it("leaves a bootable boot.py unchanged when the boot write fails", () => {
    expect(install).toMatch(/boot\.py\.rdnew/);
    expect(install).toMatch(/writeBootKeepingCameraBootable/);
    expect(install).toMatch(/camera boot\.py was left unchanged/);
    expect(install).toMatch(/phone backup still has the original boot\.py/);
    expect(install).not.toMatch(/original boot\.py was put back/);
  });

  it("restores only from a saved original and does not guess the owner files", () => {
    const restore = install.slice(install.indexOf("export async function restoreCameraBridge"));
    expect(restore).toMatch(/readCameraOriginal/);
    expect(restore).toMatch(/camera was left unchanged/);
    expect(restore).not.toMatch(/bundledOwnerOriginal/);
  });

  it("resets the camera before a repeated test picture", () => {
    const snap = install.slice(install.indexOf("export async function captureCameraTestPicture"));
    expect(snap).toMatch(/machine\.reset/);
    expect(snap).toMatch(/CAMERA_RESET_WAIT_MS/);
  });
});
