import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APK_DOWNLOAD_URL, APK_SHA256, APK_SIZE_BYTES } from "../src/lib/apk-download";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const vercel = readFileSync(new URL("../vercel.json", import.meta.url), "utf8");
const redirects = readFileSync(new URL("../public/_redirects", import.meta.url), "utf8");

describe("android apk download", () => {
  it("points Help, the README, and the old download path at the downloads branch", () => {
    expect(APK_DOWNLOAD_URL).toBe("https://github.com/RobotDriver7/RobotDriverApp/raw/downloads/RobotDriver.apk");
    expect(html).toContain(`id="android-download"`);
    expect(html).toContain(APK_DOWNLOAD_URL);
    expect(html).toContain("uninstall it once");
    expect(readme).toContain(APK_DOWNLOAD_URL);
    expect(readme).toContain("uninstall the old app once");
    expect(vercel).toContain(APK_DOWNLOAD_URL);
    expect(vercel).toContain("/download/RobotDriver.apk");
    expect(redirects).toContain(APK_DOWNLOAD_URL);
    expect(APK_SHA256).toBe("daf37a53d6a04d51da68bb8bfc4f30842d92d636e1318a8abe989bc6c78e141b");
    expect(APK_SIZE_BYTES).toBe(4983711);
  });
});
