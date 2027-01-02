import { applyHomography, type Homography } from "./calibration";
import { LASER_OFF_COMMAND } from "./laser";
import { MAT_HEIGHT_MM, MAT_WIDTH_MM, renderPhotoMat } from "./mat-synth";
import { mapSize, matMmToMap } from "./mat-map";

export type CoinTone = "copper" | "silver" | "gold";
export type CoinCurrency = "USD" | "EUR" | "GBP" | "CAD" | "AUD" | "JPY" | "CHF";

export interface CoinKind {
  id: string;
  label: string;
  value: number;
  diameterMm: number;
  tone: CoinTone;
}

export interface CameraCoin {
  index: number;
  cx: number;
  cy: number;
  diameterPx: number;
  diameterMm: number;
  tone: CoinTone;
  taught?: string;
}

export interface SortedCoin extends CameraCoin {
  kind: CoinKind | null;
  matMm: { x: number; y: number } | null;
}

export interface CoinTally {
  currency: CoinCurrency;
  coins: SortedCoin[];
  counts: { kind: CoinKind; count: number }[];
  unknown: number;
  total: number;
}

const TABLES: Record<CoinCurrency, CoinKind[]> = {
  USD: [
    { id: "penny", label: "Penny", value: 0.01, diameterMm: 19.05, tone: "copper" },
    { id: "nickel", label: "Nickel", value: 0.05, diameterMm: 21.21, tone: "silver" },
    { id: "dime", label: "Dime", value: 0.1, diameterMm: 17.91, tone: "silver" },
    { id: "quarter", label: "Quarter", value: 0.25, diameterMm: 24.26, tone: "silver" },
    { id: "half", label: "Half dollar", value: 0.5, diameterMm: 30.61, tone: "silver" },
    { id: "dollar", label: "Dollar coin", value: 1, diameterMm: 26.49, tone: "silver" },
  ],
  EUR: [
    { id: "eur-1c", label: "1 cent", value: 0.01, diameterMm: 16.25, tone: "copper" },
    { id: "eur-2c", label: "2 cent", value: 0.02, diameterMm: 18.75, tone: "copper" },
    { id: "eur-5c", label: "5 cent", value: 0.05, diameterMm: 21.25, tone: "copper" },
    { id: "eur-10c", label: "10 cent", value: 0.1, diameterMm: 19.75, tone: "gold" },
    { id: "eur-20c", label: "20 cent", value: 0.2, diameterMm: 22.25, tone: "gold" },
    { id: "eur-50c", label: "50 cent", value: 0.5, diameterMm: 24.25, tone: "gold" },
    { id: "eur-1", label: "1 euro", value: 1, diameterMm: 23.25, tone: "silver" },
    { id: "eur-2", label: "2 euro", value: 2, diameterMm: 25.75, tone: "silver" },
  ],
  GBP: [
    { id: "gbp-1p", label: "1 penny", value: 0.01, diameterMm: 20.3, tone: "copper" },
    { id: "gbp-2p", label: "2 pence", value: 0.02, diameterMm: 25.9, tone: "copper" },
    { id: "gbp-5p", label: "5 pence", value: 0.05, diameterMm: 18.0, tone: "silver" },
    { id: "gbp-10p", label: "10 pence", value: 0.1, diameterMm: 24.5, tone: "silver" },
    { id: "gbp-20p", label: "20 pence", value: 0.2, diameterMm: 21.4, tone: "silver" },
    { id: "gbp-50p", label: "50 pence", value: 0.5, diameterMm: 27.3, tone: "silver" },
    { id: "gbp-1", label: "1 pound", value: 1, diameterMm: 23.43, tone: "gold" },
    { id: "gbp-2", label: "2 pounds", value: 2, diameterMm: 28.4, tone: "silver" },
  ],
  CAD: [
    { id: "cad-5c", label: "5 cents", value: 0.05, diameterMm: 21.2, tone: "silver" },
    { id: "cad-10c", label: "10 cents", value: 0.1, diameterMm: 18.03, tone: "silver" },
    { id: "cad-25c", label: "25 cents", value: 0.25, diameterMm: 23.88, tone: "silver" },
    { id: "cad-50c", label: "50 cents", value: 0.5, diameterMm: 27.13, tone: "silver" },
    { id: "cad-1", label: "1 dollar", value: 1, diameterMm: 26.5, tone: "gold" },
    { id: "cad-2", label: "2 dollars", value: 2, diameterMm: 28.0, tone: "silver" },
  ],
  AUD: [
    { id: "aud-5c", label: "5 cents", value: 0.05, diameterMm: 19.41, tone: "silver" },
    { id: "aud-10c", label: "10 cents", value: 0.1, diameterMm: 23.6, tone: "silver" },
    { id: "aud-20c", label: "20 cents", value: 0.2, diameterMm: 28.65, tone: "silver" },
    { id: "aud-50c", label: "50 cents", value: 0.5, diameterMm: 31.65, tone: "silver" },
    { id: "aud-1", label: "1 dollar", value: 1, diameterMm: 25.0, tone: "gold" },
    { id: "aud-2", label: "2 dollars", value: 2, diameterMm: 20.5, tone: "gold" },
  ],
  JPY: [
    { id: "jpy-1", label: "1 yen", value: 1, diameterMm: 20.0, tone: "silver" },
    { id: "jpy-5", label: "5 yen", value: 5, diameterMm: 22.0, tone: "gold" },
    { id: "jpy-10", label: "10 yen", value: 10, diameterMm: 23.5, tone: "copper" },
    { id: "jpy-50", label: "50 yen", value: 50, diameterMm: 21.0, tone: "silver" },
    { id: "jpy-100", label: "100 yen", value: 100, diameterMm: 22.6, tone: "silver" },
    { id: "jpy-500", label: "500 yen", value: 500, diameterMm: 26.5, tone: "gold" },
  ],
  CHF: [
    { id: "chf-5", label: "5 rappen", value: 0.05, diameterMm: 17.15, tone: "gold" },
    { id: "chf-10", label: "10 rappen", value: 0.1, diameterMm: 19.15, tone: "silver" },
    { id: "chf-20", label: "20 rappen", value: 0.2, diameterMm: 21.05, tone: "silver" },
    { id: "chf-50", label: "1/2 franc", value: 0.5, diameterMm: 18.2, tone: "silver" },
    { id: "chf-1", label: "1 franc", value: 1, diameterMm: 23.2, tone: "silver" },
    { id: "chf-2", label: "2 francs", value: 2, diameterMm: 27.4, tone: "silver" },
    { id: "chf-5f", label: "5 francs", value: 5, diameterMm: 31.45, tone: "silver" },
  ],
};

const LOCAL_CURRENCY: Record<string, CoinCurrency> = {
  en: "USD",
  fr: "EUR",
  de: "EUR",
  es: "EUR",
  it: "EUR",
  nl: "EUR",
  pt: "EUR",
  fi: "EUR",
  el: "EUR",
  ga: "EUR",
  ja: "JPY",
  gb: "GBP",
  ca: "CAD",
  au: "AUD",
  jp: "JPY",
  ch: "CHF",
};

export function currencyForLanguage(lang: string): CoinCurrency {
  const key = lang.trim().toLowerCase().replace("_", "-");
  const base = key.split("-")[0] || "en";
  if (base === "en") return "USD";
  return LOCAL_CURRENCY[key] ?? LOCAL_CURRENCY[base] ?? "USD";
}

export function coinsForCurrency(currency: CoinCurrency): CoinKind[] {
  return TABLES[currency];
}

export function cameraCoinCommand(currency: CoinCurrency): string {
  return `M118 P0 CAMCOIN ${currency}`;
}

export function cameraCoinTeachCommand(label: string): string {
  const safe = label.trim().toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 16) || "coin";
  return `M118 P0 CAMCOIN TEACH ${safe}`;
}

function toneOf(raw: string): CoinTone {
  const text = raw.toLowerCase();
  if (text === "c" || text === "copper") return "copper";
  if (text === "g" || text === "gold") return "gold";
  return "silver";
}

export function parseCamCoinHeader(line: string): { count: number; mmPerPx: number } | null {
  const match = line.match(/\bCAMCN\s+(\d+)\s+(\d+(?:\.\d+)?)\s*$/i);
  if (!match) return null;
  return { count: Number(match[1]), mmPerPx: Number(match[2]) };
}

export function parseCamCoin(line: string): CameraCoin | null {
  const match = line.match(/\bCAMCN\s+(\d+)\s+(-?\d+)\s+(-?\d+)\s+(\d+(?:\.\d+)?)\s+([csg]|copper|silver|gold)(?:\s+(\d+(?:\.\d+)?))?(?:\s+([A-Za-z0-9-]+))?\s*$/i);
  if (!match) return null;
  const diameterPx = Number(match[4]);
  const diameterMm = match[6] ? Number(match[6]) : 0;
  return {
    index: Number(match[1]),
    cx: Number(match[2]),
    cy: Number(match[3]),
    diameterPx,
    diameterMm,
    tone: toneOf(match[5]!),
    taught: match[7],
  };
}

export function parseCamCoins(lines: readonly string[]): CameraCoin[] {
  return lines.map(parseCamCoin).filter((coin): coin is CameraCoin => !!coin);
}

export function identifyCoin(coin: CameraCoin, currency: CoinCurrency): CoinKind | null {
  const table = TABLES[currency];
  if (coin.taught) {
    const taught = table.find((kind) => kind.id === coin.taught);
    if (taught) return taught;
  }
  const diameter = coin.diameterMm > 0 ? coin.diameterMm : 0;
  if (!(diameter > 0)) return null;
  let best: CoinKind | null = null;
  let bestScore = Infinity;
  for (const kind of table) {
    const delta = Math.abs(kind.diameterMm - diameter);
    if (delta > 1.7) continue;
    const tonePenalty = kind.tone === coin.tone ? 0 : 0.8;
    const score = delta + tonePenalty;
    if (score < bestScore) {
      bestScore = score;
      best = kind;
    }
  }
  return best;
}

export function sortCoins(coins: readonly CameraCoin[], currency: CoinCurrency, homography: Homography | null): CoinTally {
  const sorted: SortedCoin[] = coins.map((coin) => {
    const mapped = homography ? applyHomography(homography, { x: coin.cx, y: coin.cy }) : null;
    const matMm = mapped && mapped.x >= -2 && mapped.y >= -2 && mapped.x <= MAT_WIDTH_MM + 2 && mapped.y <= MAT_HEIGHT_MM + 2
      ? { x: mapped.x, y: mapped.y }
      : mapped;
    return { ...coin, kind: identifyCoin(coin, currency), matMm: matMm ?? null };
  });
  const counts = TABLES[currency].map((kind) => ({
    kind,
    count: sorted.filter((coin) => coin.kind?.id === kind.id).length,
  })).filter((row) => row.count > 0);
  const total = sorted.reduce((sum, coin) => sum + (coin.kind?.value ?? 0), 0);
  return {
    currency,
    coins: sorted,
    counts,
    unknown: sorted.filter((coin) => !coin.kind).length,
    total: Math.round(total * 100) / 100,
  };
}

export function formatCoinMoney(total: number, currency: CoinCurrency, lang: string): string {
  const zeroDecimal = currency === "JPY";
  const amount = zeroDecimal ? String(Math.round(total)) : total.toFixed(2);
  if (currency === "USD") return `$${amount}`;
  if (currency === "EUR") return lang === "fr" || lang === "de" ? `${amount.replace(".", ",")} €` : `€${amount}`;
  if (currency === "GBP") return `£${amount}`;
  if (currency === "JPY") return `¥${amount}`;
  return `${amount} ${currency}`;
}

export function coinTallyText(tally: CoinTally, lang: string): string {
  if (!tally.coins.length) return "No coins found on the mat.";
  const rows = tally.counts.map((row) => `${row.kind.label}: ${row.count}`);
  if (tally.unknown) rows.push(`Unknown: ${tally.unknown}`);
  rows.push(`Total ${formatCoinMoney(tally.total, tally.currency, lang)}`);
  return rows.join(" · ");
}

export function coinPointMoves(coins: readonly SortedCoin[], safeZ: number): string[] {
  const lines = [LASER_OFF_COMMAND, "G90", `G0 Z${safeZ.toFixed(2)} F1200`, "M400"];
  for (const coin of coins) {
    if (!coin.matMm) continue;
    lines.push(LASER_OFF_COMMAND);
    lines.push(`G0 X${coin.matMm.x.toFixed(2)} Y${coin.matMm.y.toFixed(2)} F1800`);
    lines.push("M400");
  }
  lines.push(LASER_OFF_COMMAND);
  return lines;
}

export function drawCoinMap(canvas: HTMLCanvasElement, tally: CoinTally): void {
  const size = mapSize();
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#1d3b2a";
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.strokeStyle = "rgba(244, 241, 234, 0.28)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= MAT_WIDTH_MM; x += 25.4) {
    const a = matMmToMap({ x, y: 0 }, size.width, size.height);
    const b = matMmToMap({ x, y: MAT_HEIGHT_MM }, size.width, size.height);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  for (let y = 0; y <= MAT_HEIGHT_MM; y += 25.4) {
    const a = matMmToMap({ x: 0, y }, size.width, size.height);
    const b = matMmToMap({ x: MAT_WIDTH_MM, y }, size.width, size.height);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  for (const coin of tally.coins) {
    if (!coin.matMm) continue;
    const point = matMmToMap(coin.matMm, size.width, size.height);
    const radius = Math.max(8, (coin.diameterMm / MAT_WIDTH_MM) * size.width / 2);
    const x = Math.min(size.width - radius - 2, Math.max(radius + 2, point.x));
    const y = Math.min(size.height - radius - 2, Math.max(radius + 2, point.y));
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = coin.tone === "copper" ? "#e0a15a" : coin.tone === "gold" ? "#e2c56a" : "#d5dde6";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#f4f1ea";
    ctx.font = "12px sans-serif";
    ctx.fillText(coin.kind?.label ?? "?", Math.min(size.width - 52, x + radius + 3), y + 4);
  }
}

export function mockCoinLines(currency: CoinCurrency): string[] {
  const sample = TABLES[currency].slice(0, 4);
  const spots = [
    { x: 40, y: 40 },
    { x: 100, y: 70 },
    { x: 150, y: 50 },
    { x: 80, y: 110 },
  ];
  const photo = renderPhotoMat();
  const lines = [`CAMCN ${sample.length} 0.85`];
  sample.forEach((kind, index) => {
    const pixel = applyHomography(photo.matToPixel, spots[index]!) ?? { x: 320, y: 240 };
    const tone = kind.tone === "copper" ? "c" : kind.tone === "gold" ? "g" : "s";
    const px = Math.round(kind.diameterMm / 0.85);
    lines.push(`CAMCN ${index + 1} ${Math.round(pixel.x)} ${Math.round(pixel.y)} ${px} ${tone} ${kind.diameterMm.toFixed(2)}`);
  });
  return lines;
}
