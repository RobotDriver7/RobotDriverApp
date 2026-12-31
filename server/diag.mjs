import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const MAX_BODY = 64 * 1024;
const MAX_EVENTS = 40;
const BLOCKED = /data:image|image\/jpeg|camera frame|photo|design svg|\.jpg|\.png|base64,/i;

const cache = globalThis;

function published() {
  return (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
}

function diagToken() {
  const token = process.env.ROBOTDRIVER_DIAG_TOKEN?.trim() ?? "";
  if (token) return token;
  if (!published()) return "local-dev-diag-token";
  return "";
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function hashKey(value) {
  return createHash("sha256").update(String(value)).digest("hex");
}

export function sanitizeText(value) {
  const text = String(value ?? "").slice(0, 2000);
  if (BLOCKED.test(text)) return "[removed]";
  return text;
}

export function sanitizeEvent(event) {
  const kind = sanitizeText(event?.kind || "usage").slice(0, 40);
  const payload = event && typeof event === "object" ? event : {};
  const clean = {
    t: Number(payload.t) || Date.now(),
    kind,
    text: sanitizeText(payload.text || ""),
  };
  if (payload.data && typeof payload.data === "object" && !Array.isArray(payload.data)) {
    clean.data = {};
    for (const [key, value] of Object.entries(payload.data).slice(0, 12)) {
      if (/photo|image|frame|jpeg|design|svg|email|serial/i.test(key)) continue;
      clean.data[sanitizeText(key).slice(0, 40)] = typeof value === "number" ? value : sanitizeText(value);
    }
  }
  return clean;
}

async function sql(text, params = []) {
  const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
  if (databaseUrl) {
    cache.diagPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await cache.diagPool.query(text, params)).rows;
  }
  if (published()) throw new Error("DATABASE_URL is not set");
  cache.diagLocal ??= startLocal();
  const db = await cache.diagLocal;
  await applyLocalMigrations(db);
  return (await db.query(text, params)).rows;
}

async function applyLocalMigrations(db) {
  await db.exec("create table if not exists schema_migrations (name text primary key)");
  const done = new Set((await db.query("select name from schema_migrations")).rows.map((row) => row.name));
  const files = (await readdir("migrations").catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files.filter((name) => !done.has(name))) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
    await db.query("insert into schema_migrations (name) values ($1)", [file]);
  }
}

async function startLocal() {
  const db = new PGlite(process.env.NODE_ENV === "production" ? undefined : ".pglite");
  await applyLocalMigrations(db);
  return db;
}

function json(status, body) {
  return { status, headers: { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "access-control-allow-methods": "GET, POST, OPTIONS" }, body: JSON.stringify(body) };
}

export async function handleDiagRequest({ method, url, body }) {
  const parsed = new URL(url, "http://robotdriver.local");
  if (method === "OPTIONS") return json(204, {});
  if (method === "POST") {
    if ((body || "").length > MAX_BODY) return json(413, { error: "Report is too large." });
    let payload;
    try {
      payload = JSON.parse(body || "{}");
    } catch {
      return json(400, { error: "Report was not JSON." });
    }
    const installId = sanitizeText(payload.installId || "").slice(0, 80);
    if (!/^[a-zA-Z0-9-]{8,80}$/.test(installId)) return json(400, { error: "Install id is missing." });
    if (payload.action === "unlock") {
      const expected = diagToken();
      if (!expected) return json(503, { error: "Diagnostics token is not configured." });
      const code = String(payload.code || "");
      if (!safeEqual(code, expected)) return json(401, { error: "Owner code was not accepted." });
      const deviceKey = randomBytes(32).toString("hex");
      await sql(
        "insert into diag_devices (install_id, key_hash, unlocked_at) values ($1, $2, now()) on conflict (install_id) do update set key_hash = excluded.key_hash, unlocked_at = now()",
        [installId, hashKey(deviceKey)],
      );
      return json(200, { ok: true, deviceKey });
    }
    const deviceKey = String(payload.deviceKey || "");
    const unlocked = deviceKey
      ? await sql("select key_hash from diag_devices where install_id = $1", [installId])
      : [];
    if (!unlocked[0] || !safeEqual(unlocked[0].key_hash, hashKey(deviceKey))) {
      return json(401, { error: "This device is not unlocked for diagnostics." });
    }
    const deviceName = sanitizeText(payload.deviceName || "").slice(0, 40);
    const events = Array.isArray(payload.events) ? payload.events.slice(0, MAX_EVENTS).map(sanitizeEvent) : [];
    if (!events.length) return json(400, { error: "No events." });
    for (const event of events) {
      await sql(
        "insert into diag_events (install_id, device_name, kind, payload) values ($1, $2, $3, $4::jsonb)",
        [installId, deviceName || null, event.kind, JSON.stringify(event)],
      );
    }
    return json(200, { ok: true, stored: events.length });
  }
  if (method === "GET") {
    const expected = diagToken();
    if (!expected) return json(503, { error: "Diagnostics token is not configured." });
    const token = parsed.searchParams.get("token") || "";
    if (!safeEqual(token, expected)) return json(401, { error: "Token required." });
    const device = (parsed.searchParams.get("device") || "").trim();
    const sinceRaw = parsed.searchParams.get("since") || "";
    const since = sinceRaw ? new Date(Number(sinceRaw) || sinceRaw) : new Date(0);
    if (Number.isNaN(since.getTime())) return json(400, { error: "since must be a date or milliseconds." });
    const rows = device
      ? await sql(
        "select id, received_at, install_id, device_name, kind, payload from diag_events where received_at >= $1 and (install_id = $2 or device_name = $2) order by received_at asc limit 500",
        [since.toISOString(), device],
      )
      : await sql(
        "select id, received_at, install_id, device_name, kind, payload from diag_events where received_at >= $1 order by received_at asc limit 500",
        [since.toISOString()],
      );
    return json(200, {
      device: device || null,
      since: since.toISOString(),
      events: rows.map((row) => ({
        id: row.id,
        receivedAt: row.received_at,
        installId: row.install_id,
        deviceName: row.device_name,
        kind: row.kind,
        payload: row.payload,
      })),
    });
  }
  return json(405, { error: "Use GET or POST." });
}

export async function readNodeBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
