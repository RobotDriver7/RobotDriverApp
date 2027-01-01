import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const root = resolve(new URL("..", import.meta.url).pathname);
const built = resolve(root, "android/app/build/outputs/apk/debug/app-debug.apk");
const dest = resolve(root, "public/download/RobotDriver.apk");
const dist = resolve(root, "dist/download/RobotDriver.apk");

if (!existsSync(built) && !existsSync(dest)) {
  console.log("No Android APK is present yet. Build it with Gradle, then run npm run build again.");
  process.exit(0);
}

const source = existsSync(built) ? built : dest;
mkdirSync(dirname(dest), { recursive: true });
if (source !== dest) copyFileSync(source, dest);
if (existsSync(resolve(root, "dist"))) {
  mkdirSync(dirname(dist), { recursive: true });
  copyFileSync(dest, dist);
}
console.log(`Packed ${dest}`);
