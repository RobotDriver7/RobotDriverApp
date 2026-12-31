import { describe, expect, it } from "vitest";
import { handleDiagRequest, sanitizeEvent } from "../server/diag.mjs";

describe("diagnostics endpoint", () => {
  it("strips pictures and rejects a read without the token", async () => {
    const cleaned = sanitizeEvent({ kind: "camera", text: "data:image/jpeg;base64,abcd", data: { frame: "nope", step: "repl" } });
    expect(cleaned.text).toBe("[removed]");
    expect(cleaned.data?.frame).toBeUndefined();
    expect(cleaned.data?.step).toBe("repl");
    const denied = await handleDiagRequest({ method: "GET", url: "/api/diag?token=wrong", body: "" });
    expect(denied.status).toBe(401);
  });

  it("stores a posted event and returns it to the owner token", async () => {
    const installId = "install-test-01";
    const posted = await handleDiagRequest({
      method: "POST",
      url: "/api/diag",
      body: JSON.stringify({
        installId,
        deviceName: "bench",
        events: [{ t: Date.now(), kind: "usage", text: "screen diagnostics" }],
      }),
    });
    expect(posted.status).toBe(200);
    const read = await handleDiagRequest({
      method: "GET",
      url: `/api/diag?token=local-dev-diag-token&device=${installId}`,
      body: "",
    });
    expect(read.status).toBe(200);
    const body = JSON.parse(read.body) as { events: Array<{ installId: string; payload: { text: string } }> };
    expect(body.events.some((event) => event.installId === installId && event.payload.text === "screen diagnostics")).toBe(true);
  });
});
