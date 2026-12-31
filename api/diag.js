import { handleDiagRequest, readNodeBody } from "../server/diag.mjs";

export default async function handler(req, res) {
  const body = req.method === "POST" ? await readNodeBody(req) : "";
  if (body == null) {
    res.statusCode = 413;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ error: "Report is too large." }));
    return;
  }
  const result = await handleDiagRequest({ method: req.method || "GET", url: req.url || "/api/diag", body });
  res.statusCode = result.status;
  for (const [key, value] of Object.entries(result.headers)) res.setHeader(key, value);
  res.end(result.status === 204 ? "" : result.body);
}
