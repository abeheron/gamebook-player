import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  testIgnore: process.env.DEMO_CURSOR === "1" ? undefined : ["**/p23b-record.spec.ts", "**/p16-record.spec.ts", "**/p11-record.spec.ts", "**/p30-record.spec.ts", "**/p31-record.spec.ts", "**/p34-record.spec.ts", "**/p32-record.spec.ts", "**/p33-record.spec.ts", "**/p35-record.spec.ts", "**/p37-record.spec.ts", "**/p38-record.spec.ts", "**/p39-record.spec.ts", "**/p40-record.spec.ts", "**/p41-record.spec.ts", "**/p42-record.spec.ts", "**/p43-record.spec.ts", "**/p44-record.spec.ts", "**/p45-record.spec.ts", "**/p47-record.spec.ts", "**/p48-record.spec.ts", "**/p49-record.spec.ts", "**/p50-record.spec.ts"],
  timeout: 30_000,
  use: {
    baseURL: "http://127.0.0.1:4173",
    serviceWorkers: "allow",
  },
  webServer: {
    command: "npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
