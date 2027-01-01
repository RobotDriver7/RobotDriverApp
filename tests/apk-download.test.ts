import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APK_DOWNLOAD_URL } from "../src/lib/apk-download";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const vercel = readFileSync(new URL("../vercel.json", import.meta.url), "utf8");
const redirects = readFileSync(new URL("../public/_redirects", import.meta.url), "utf8");

describe("android apk download", () => {
  it("points Help and the README at the live app download", () => {
    expect(APK_DOWNLOAD_URL).toBe("https://robotdriver.apps.grok.bot/download/RobotDriver.apk");
    expect(html).toContain(`id="android-download"`);
    expect(html).toContain(APK_DOWNLOAD_URL);
    expect(html).toContain("uninstall it once");
    expect(readme).toContain(APK_DOWNLOAD_URL);
    expect(readme).toContain("uninstall the old app once");
    expect(vercel).toContain("/download/RobotDriver.apk");
    expect(vercel).not.toContain("github.com");
    expect(redirects).not.toContain("github.com");
  });
});
