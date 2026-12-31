import { describe, expect, it } from "vitest";
import { richTextHtml } from "../src/lib/rich-text";

describe("instruction markup", () => {
  it("renders bold actions and italic tips, and escapes tags", () => {
    expect(richTextHtml("**Wear goggles.** *Stay close.*")).toBe("<strong>Wear goggles.</strong> <em>Stay close.</em>");
    expect(richTextHtml("<script>alert(1)</script>")).toBe("&lt;script&gt;alert(1)&lt;/script&gt;");
  });
});
