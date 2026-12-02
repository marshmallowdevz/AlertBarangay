// Prepares the Android shell and syncs it: `npm run cap:sync`.
// 1. Writes capacitor-www/app-url.js so the offline page's "Try again" reopens the live site.
// 2. Runs `npx cap sync android` (copies config + web assets, updates native plugins).
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import nextEnv from "@next/env";

const root = process.cwd();
nextEnv.loadEnvConfig(root);
const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://your-deployed-app-url.vercel.app").trim().replace(/\/+$/, "");

writeFileSync(join(root, "capacitor-www", "app-url.js"), `window.ALERTBARANGAY_URL = ${JSON.stringify(appUrl)};\n`);
console.log(`[cap-sync] App URL: ${appUrl}`);

const result = spawnSync("npx", ["cap", "sync", "android"], { stdio: "inherit", shell: process.platform === "win32" });
process.exit(result.status ?? 1);
