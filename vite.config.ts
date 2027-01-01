import { defineConfig, type Plugin } from "vitest/config";

const APK_RELEASE_URL =
  "https://github.com/RobotDriver7/RobotDriverApp/releases/download/v-camera-fix-22/RobotDriver.apk";

function apkDownloadHeaders(): Plugin {
  const apply = (server: { middlewares: { use: (fn: (req: { url?: string }, res: { statusCode: number; setHeader: (name: string, value: string) => void; end: () => void }, next: () => void) => void) => void } }) => {
    server.middlewares.use((req, res, next) => {
      if (req.url?.split("?")[0] === "/download/RobotDriver.apk") {
        res.statusCode = 302;
        res.setHeader("Location", APK_RELEASE_URL);
        res.end();
        return;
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
