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
    expect(APK_SHA256).toBe("a3097ebab620d72e715089b397e7ed4316928426e3e4fbf6839c6b2f6c60c35c");
    expect(APK_SIZE_BYTES).toBe(4967347);
  });
});
