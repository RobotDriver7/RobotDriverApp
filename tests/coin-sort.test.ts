import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  cameraCoinCommand,
  coinPointMoves,
  coinTallyText,
  coinsForCurrency,
  currencyForLanguage,
  identifyCoin,
  mockCoinLines,
  parseCamCoin,
  parseCamCoinHeader,
  parseCamCoins,
  sortCoins,
} from "../src/lib/coin-sort";
import { matFromCamFind } from "../src/lib/camfind";
import { AI_PROJECTS } from "../src/lib/learn-projects";
import { MockArmPort, mockCamFindResult } from "../src/lib/mock-arm";
import { MAT_HEIGHT_MM, MAT_WIDTH_MM } from "../src/lib/mat-synth";

const main = readFileSync(new URL("../public/camera/main.py", import.meta.url), "utf8");
const safe = readFileSync(new URL("../public/camera/safe_main.py", import.meta.url), "utf8");
const lcd = readFileSync(new URL("../public/camera/rd_lcd.py", import.meta.url), "utf8");
const bridge = readFileSync(new URL("../public/camera/bridge.py", import.meta.url), "utf8");
const ai = readFileSync(new URL("../public/camera/rd_ai.py", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

describe("coin sorter", () => {
  it("follows the app language and keeps the real coin diameters", () => {
    expect(currencyForLanguage("en")).toBe("USD");
    expect(currencyForLanguage("fr")).toBe("EUR");
    expect(currencyForLanguage("de")).toBe("EUR");
    expect(currencyForLanguage("ja")).toBe("JPY");
    expect(currencyForLanguage("ko")).toBe("USD");
    const usd = coinsForCurrency("USD");
    expect(usd.map((coin) => coin.id)).toEqual(["penny", "nickel", "dime", "quarter", "half", "dollar"]);
    expect(usd.find((coin) => coin.id === "penny")?.diameterMm).toBe(19.05);
    expect(usd.find((coin) => coin.id === "nickel")?.diameterMm).toBe(21.21);
    expect(usd.find((coin) => coin.id === "dime")?.diameterMm).toBe(17.91);
    expect(usd.find((coin) => coin.id === "quarter")?.diameterMm).toBe(24.26);
    expect(usd.find((coin) => coin.id === "half")?.diameterMm).toBe(30.61);
    expect(usd.find((coin) => coin.id === "dollar")?.diameterMm).toBe(26.49);
    expect(identifyCoin({ index: 1, cx: 10, cy: 10, diameterPx: 22, diameterMm: 19.05, tone: "copper" }, "USD")?.id).toBe("penny");
    expect(identifyCoin({ index: 1, cx: 10, cy: 10, diameterPx: 22, diameterMm: 24.26, tone: "silver" }, "USD")?.id).toBe("quarter");
    expect(identifyCoin({ index: 1, cx: 10, cy: 10, diameterPx: 22, diameterMm: 23.25, tone: "silver" }, "EUR")?.id).toBe("eur-1");
  });

  it("parses camera coins, tallies value, and points with the laser off", () => {
    const lines = mockCoinLines("USD");
    expect(parseCamCoinHeader(lines[0]!)).toEqual({ count: 4, mmPerPx: 0.85 });
    const coins = parseCamCoins(lines);
    expect(coins).toHaveLength(4);
    expect(parseCamCoin(lines[1]!)?.tone).toBe("copper");
    const tally = sortCoins(coins, "USD", null);
    expect(tally.counts.find((row) => row.kind.id === "penny")?.count).toBe(1);
    expect(tally.total).toBeCloseTo(0.41, 5);
    const found = mockCamFindResult();
    const mapped = sortCoins(coins, "USD", found ? matFromCamFind(found)?.homography ?? null : null);
    expect(mapped.coins.every((coin) => coin.matMm && coin.matMm.x > 8 && coin.matMm.y > 8 && coin.matMm.x < MAT_WIDTH_MM - 8 && coin.matMm.y < MAT_HEIGHT_MM - 8)).toBe(true);
    expect(coinTallyText(tally, "en")).toMatch(/Total \$0\.41/);
    const moves = coinPointMoves(tally.coins.map((coin) => ({ ...coin, matMm: { x: 40, y: 50 } })), 30);
    expect(moves[0]).toBe("M1601 S0");
    expect(moves.join("\n")).not.toMatch(/G28/);
    expect(moves.filter((line) => line === "M1601 S0").length).toBeGreaterThan(2);
    expect(cameraCoinCommand("EUR")).toBe("M118 P0 CAMCOIN EUR");
  });

  it("ships the AI tile, Learn entry, camera circle check, and mock reply", async () => {
    expect(AI_PROJECTS.some((project) => project.id === "ai-coin-sorter" && project.feature === "coin")).toBe(true);
    expect(html).toMatch(/id="ai-coin-map"/);
    expect(html).toMatch(/Point to each/);
    expect(app).toMatch(/runCoinSorter/);
    expect(app).toMatch(/mockHardwareOpen/);
    expect(bridge).toMatch(/CAMCOIN/);
    expect(ai).toMatch(/find_circles/);
    expect(ai).toMatch(/CAMCN/);
    expect(ai).not.toMatch(/\.kmodel|load_kmodel/);
    const port = new MockArmPort("bridge");
    const lines: string[] = [];
    await port.start((chunk) => lines.push(new TextDecoder().decode(chunk)), () => undefined);
    await port.write(new TextEncoder().encode("M118 P0 CAMSTART\n"));
    await port.write(new TextEncoder().encode("M118 P0 CAMCOIN USD\n"));
    await new Promise((resolve) => setTimeout(resolve, 30));
    const text = lines.join("");
    expect(text).toMatch(/CAMCN/);
    expect(parseCamCoins(text.split(/\n/)).length).toBeGreaterThan(0);
    await port.close();
  });
});

describe("camera white LCD guard", () => {
  it("catches a launch crash, shows it, and can boot safe mode", () => {
    expect(main).toMatch(/except Exception as e/);
    expect(main).toMatch(/CAMERR/);
    expect(main).toMatch(/rd_lcd/);
    expect(main).toMatch(/CAMERR/);
    expect(main).not.toMatch(/rd_huenit_once/);
    expect(main).toMatch(/repl_uart/);
    expect(main).toMatch(/UART1/);
    expect(safe).toMatch(/CAMOK/);
    expect(safe).toMatch(/RobotDriver|rd_lcd\.logo/);
    expect(safe).not.toMatch(/sensor\.reset/);
    expect(lcd).toMatch(/lcd\.init\(\)/);
    expect(lcd).toMatch(/sensor\.set_framesize\(sensor\.QVGA\)/);
    expect(lcd).not.toMatch(/dual_buff/);
    expect(app).toMatch(/Camera boot output/);
    expect(app).toMatch(/captureCameraBootOutput/);
  });
});
