import { defineConfig, type Plugin } from "vitest/config";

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

export default defineConfig({
  plugins: [apkDownloadHeaders()],
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
