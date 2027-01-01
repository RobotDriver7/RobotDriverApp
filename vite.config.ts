import { createReadStream, existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vitest/config";

function apkDownloadHeaders(): Plugin {
  const apply = (server: {
    middlewares: {
      use: (
        fn: (
          req: { url?: string },
          res: {
            statusCode: number;
            setHeader: (name: string, value: string) => void;
            end: (chunk?: unknown) => void;
          },
          next: () => void,
        ) => void,
      ) => void;
    };
  }) => {
    server.middlewares.use((req, res, next) => {
      if (req.url?.split("?")[0] !== "/download/RobotDriver.apk") {
        next();
        return;
      }
      const file = resolve("public/download/RobotDriver.apk");
      if (!existsSync(file)) {
        res.statusCode = 404;
        res.end();
        return;
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/vnd.android.package-archive");
      res.setHeader("Content-Disposition", 'attachment; filename="RobotDriver.apk"');
      res.setHeader("Content-Length", String(statSync(file).size));
      createReadStream(file).pipe(res as unknown as NodeJS.WritableStream);
    });
  };
  return {
    name: "apk-download-headers",
    configureServer: apply,
    configurePreviewServer: apply,
  };
}

export default defineConfig({
  plugins: [apkDownloadHeaders()],
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
