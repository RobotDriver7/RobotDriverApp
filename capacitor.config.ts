import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "bot.grok.robotdriver",
  appName: "RobotDriver",
  webDir: "dist",
  android: {
    allowMixedContent: false,
  },
};

export default config;
