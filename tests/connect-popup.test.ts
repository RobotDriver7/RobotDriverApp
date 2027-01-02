import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const tutorial = readFileSync(new URL("../src/lib/tutorial.ts", import.meta.url), "utf8");
const press = readFileSync(new URL("../src/lib/press.ts", import.meta.url), "utf8");

describe("connect popup", () => {
  it("opens once after the tutorial and disclaimer, as a pinned centered modal", () => {
    expect(html).not.toMatch(/id="tab-connect"/);
    expect(html).toMatch(/id="connect-sheet"/);
    expect(html).toMatch(/id="bluetooth"/);
    expect(html).toMatch(/id="connect-usb-arm"/);
    expect(html).toMatch(/id="connect-camera-usb"/);
    expect(html).toMatch(/id="link-chip"/);
    expect(css).toMatch(/\.connect-sheet \{/);
    expect(css).toMatch(/position: fixed;\s*inset: 0;/);
    expect(css).toMatch(/\.connect-sheet \{[\s\S]*transform: none;/);
    expect(css).toMatch(/backdrop-filter: blur\(22px\)/);
    expect(css).toMatch(/#connect-sheet-note \{ min-height: 2\.8em; \}/);
    expect(css).toMatch(/#connect-sheet #link-status \{[\s\S]*min-height: 4\.6em;/);
    expect(css).toMatch(/grid-template-columns: repeat\(6/);
    expect(main).toMatch(/function beginHardwareConnect/);
    expect(main).toMatch(/showDisclaimer\(beginConnect\)/);
    expect(main).toMatch(/function autoDetectHardware/);
    expect(main).toMatch(/function setupCameraAfterArm/);
    expect(main).toMatch(/if \(connectPopupShown && !startupConnectOpen\) return;/);
    expect(main).toMatch(/if \(!sheet\.classList\.contains\("hidden"\)\) return;/);
    expect(press).toMatch(/dropRipple|rd-ripple/);
    const showRoot = main.slice(main.indexOf("function showRoot"), main.indexOf("function showTab"));
    expect(showRoot).not.toMatch(/offerConnectPopup/);
  });

  it("gives every tutorial box a blurred backdrop", () => {
    expect(html).toMatch(/id="tip-dim"/);
    expect(css).toMatch(/\.tip-dim \{[\s\S]*backdrop-filter: blur\(10px\)/);
    expect(css).toMatch(/\.tour-dim \{[\s\S]*backdrop-filter: blur\(10px\)/);
    expect(tutorial).toMatch(/tip-dim/);
    expect(tutorial).toMatch(/maybeTip[\s\S]*tip-dim[\s\S]*classList\.remove\("hidden"\)/);
  });

  it("asks Jog to connect or use Mock, and keeps AI on the real camera", () => {
    expect(html).toMatch(/id="jog-connect-prompt"/);
    expect(html).toMatch(/id="ai-connect-prompt"/);
    expect(html).toMatch(/Connect the arm, or switch to Mock, to jog/);
    expect(html).toMatch(/Connect the arm first. AI Models uses the real camera through the arm/);
    expect(main).toMatch(/function jogHardwareReady/);
    expect(main).toMatch(/offerConnectPopup\("Connect the arm, or switch to Mock, to jog."\)/);
    expect(main).toMatch(/offerConnectPopup\("Connect the arm first. AI Models uses the real camera through the arm."\)/);
    expect(main).not.toMatch(/Jog moves the real HUENIT/);
    expect(html).not.toMatch(/Choose device or type IP address/);
    expect(html).not.toMatch(/192\.168\.1\.189/);
    expect(main).not.toMatch(/Choose device or type IP address/);
  });

  it("waits for USB permission, serial, and a REPL reply before the camera installer", () => {
    expect(main).toMatch(/async function beginUsbCameraInstall/);
    expect(main).toMatch(/requestCameraUsbDevice/);
    expect(main).toMatch(/cameraInstallReplReady/);
    expect(main).toMatch(/The installer did not start/);
    expect(main).toMatch(/usbCameraInstallRequested/);
    const begin = main.slice(main.indexOf("async function beginUsbCameraInstall"), main.indexOf("async function beginUsbCameraInstall") + 2200);
    expect(begin.indexOf("await connectCameraInstall")).toBeGreaterThan(-1);
    expect(begin.indexOf("await connectCameraInstall")).toBeLessThan(begin.indexOf("await runCameraSetup"));
    expect(begin).toMatch(/cameraInstallReplReady/);
    expect(main).not.toMatch(/if \(realCameraUsb \|\| session\.isOpen\) \{\s*await runCameraSetup\(false\);/);
  });
});
