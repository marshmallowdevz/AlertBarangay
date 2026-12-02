// Builds the Android debug APK: `npm run apk:build`.
// Works on Windows (gradlew.bat) and macOS/Linux (./gradlew). Needs the Android SDK
// (ANDROID_HOME or android/local.properties) and JDK 21 (JAVA_HOME), e.g. the one
// bundled with Android Studio.
// The finished APK is copied to public/downloads/AlertBarangay.apk so the site's
// "Download Android App" button serves it after the next deploy.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const isWindows = process.platform === "win32";
const run = (command, args, cwd = root) => {
  const result = spawnSync(command, args, { cwd, stdio: "inherit", shell: isWindows });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

if (!existsSync(join(root, "android"))) {
  console.error('[apk] No android/ project yet. Run "npx cap add android" first.');
  process.exit(1);
}

run("node", [join("scripts", "cap-sync.mjs")]);
run(isWindows ? "gradlew.bat" : "./gradlew", ["assembleDebug"], join(root, "android"));

const apk = join(root, "android", "app", "build", "outputs", "apk", "debug", "app-debug.apk");
if (!existsSync(apk)) {
  console.error(`[apk] Build finished but ${apk} was not found.`);
  process.exit(1);
}
const target = join(root, "public", "downloads", "AlertBarangay.apk");
mkdirSync(join(root, "public", "downloads"), { recursive: true });
copyFileSync(apk, target);
console.log(`\n[apk] Built: ${apk}\n[apk] Copied to: ${target} (served at /downloads/AlertBarangay.apk after you deploy)`);
