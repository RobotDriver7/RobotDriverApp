import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { handleDiagRequest, sanitizeEvent } from "../server/diag.mjs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const client = readFileSync(new URL("../src/lib/telemetry.ts", import.meta.url), "utf8");

describe("diagnostics endpoint", () => {
  it("keeps the public settings free of a diagnostics share toggle", () => {
    expect(html).not.toMatch(/Share diagnostics/);
    expect(html).not.toMatch(/diag-opt-in/);
    expect(html).toMatch(/id="app-version"/);
    expect(html).toMatch(/id="owner-unlock"/);
    expect(html).toMatch(/Email report/);
    expect(client).not.toMatch(/local-dev-diag-token/);
    expect(client).not.toMatch(/ROBOTDRIVER_DIAG_TOKEN/);
  });

  it("strips pictures and rejects a read without the token", async () => {
    const cleaned = sanitizeEvent({ kind: "camera", text: "data:image/jpeg;base64,abcd", data: { frame: "nope", step: "repl" } });
    expect(cleaned.text).toBe("[removed]");
    expect(cleaned.data?.frame).toBeUndefined();
    expect(cleaned.data?.step).toBe("repl");
    const denied = await handleDiagRequest({ method: "GET", url: "/api/diag?token=wrong", body: "" });
    expect(denied.status).toBe(401);
  });

  it("rejects a write from a device that was not unlocked", async () => {
    const posted = await handleDiagRequest({
      method: "POST",
      url: "/api/diag",
      body: JSON.stringify({
        installId: "install-locked-01",
        events: [{ t: Date.now(), kind: "usage", text: "should not store" }],
      }),
    });
    expect(posted.status).toBe(401);
    const wrong = await handleDiagRequest({
      method: "POST",
      url: "/api/diag",
      body: JSON.stringify({ action: "unlock", installId: "install-locked-01", code: "wrong-code" }),
    });
    expect(wrong.status).toBe(401);
  });

  it("stores a posted event only after the owner code unlocks the device", async () => {
    const installId = "install-test-01";
    const unlocked = await handleDiagRequest({
      method: "POST",
      url: "/api/diag",
      body: JSON.stringify({ action: "unlock", installId, code: "local-dev-diag-token" }),
    });
    expect(unlocked.status).toBe(200);
    const deviceKey = (JSON.parse(unlocked.body) as { deviceKey: string }).deviceKey;
    expect(deviceKey).toMatch(/^[a-f0-9]{64}$/);
    const posted = await handleDiagRequest({
      method: "POST",
      url: "/api/diag",
      body: JSON.stringify({
        installId,
        deviceName: "bench",
        deviceKey,
        events: [{ t: Date.now(), kind: "usage", text: "screen diagnostics" }],
      }),
    });
    expect(posted.status).toBe(200);
    const stolen = await handleDiagRequest({
      method: "POST",
      url: "/api/diag",
      body: JSON.stringify({
        installId: "install-other-01",
        deviceKey,
        events: [{ t: Date.now(), kind: "usage", text: "stolen key" }],
      }),
    });
    expect(stolen.status).toBe(401);
    const read = await handleDiagRequest({
      method: "GET",
      url: `/api/diag?token=local-dev-diag-token&device=${installId}`,
      body: "",
    });
    expect(read.status).toBe(200);
    const body = JSON.parse(read.body) as { events: Array<{ installId: string; payload: { text: string } }> };
    expect(body.events.some((event) => event.installId === installId && event.payload.text === "screen diagnostics")).toBe(true);
    expect(body.events.some((event) => event.payload.text === "should not store" || event.payload.text === "stolen key")).toBe(false);
  });
});
