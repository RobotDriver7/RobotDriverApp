import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APK_RELEASE_URL, APK_SHA256, APK_SIZE_BYTES } from "../src/lib/apk-download";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const vercel = readFileSync(new URL("../vercel.json", import.meta.url), "utf8");
const redirects = readFileSync(new URL("../public/_redirects", import.meta.url), "utf8");

describe("android apk download", () => {
  it("points Help and /download at the GitHub release asset", () => {
    expect(html).toContain(`id="android-download"`);
    expect(html).toContain(APK_RELEASE_URL);
    expect(vercel).toContain(APK_RELEASE_URL);
    expect(vercel).toContain("/download/RobotDriver.apk");
    expect(redirects).toContain(APK_RELEASE_URL);
    expect(APK_SHA256).toBe("4a261439d9c8a040a6162097b4e4c72b21cc71f11279de141b683328573ab689");
    expect(APK_SIZE_BYTES).toBe(4976000);
  });
});
