import { defineConfig, type Plugin } from "vitest/config";
import { handleDiagRequest, readNodeBody } from "./server/diag.mjs";

function apkDownloadHeaders(): Plugin {
  const apply = (server: { middlewares: { use: (fn: (req: { url?: string }, res: { setHeader: (name: string, value: string) => void }, next: () => void) => void) => void } }) => {
    server.middlewares.use((req, res, next) => {
      if (req.url?.split("?")[0] === "/download/RobotDriver.apk") {
        res.setHeader("Content-Type", "application/vnd.android.package-archive");
        res.setHeader("Content-Disposition", "attachment; filename=\"RobotDriver.apk\"");
      }
      next();
    });
  };
  return {
    name: "apk-download-headers",
    configureServer: apply,
    configurePreviewServer: apply,
  };
}

function diagApi(): Plugin {
  const apply = (server: { middlewares: { use: (fn: (req: { url?: string; method?: string }, res: { statusCode: number; setHeader: (name: string, value: string) => void; end: (body?: string) => void }, next: () => void) => void) => void } }) => {
    server.middlewares.use((req, res, next) => {
      if (!req.url?.startsWith("/api/diag")) {
        next();
        return;
      }
      void (async () => {
        const body = req.method === "POST" ? await readNodeBody(req as AsyncIterable<Buffer>) : "";
        if (body == null) {
          res.statusCode = 413;
          res.end(JSON.stringify({ error: "Report is too large." }));
          return;
        }
        const result = await handleDiagRequest({ method: req.method || "GET", url: req.url || "/api/diag", body });
        res.statusCode = result.status;
        for (const [key, value] of Object.entries(result.headers)) res.setHeader(key, value);
        res.end(result.status === 204 ? "" : result.body);
      })().catch(() => {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: "Diagnostics failed." }));
      });
    });
  };
  return { name: "diag-api", configureServer: apply, configurePreviewServer: apply };
}

export default defineConfig({
  plugins: [apkDownloadHeaders(), diagApi()],
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
