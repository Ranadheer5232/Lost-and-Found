import { spawn, execSync } from "child_process";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { chromium } from "playwright";
import { MongoMemoryServer } from "mongodb-memory-server";

const ARTIFACT_DIR =
  "C:\\Users\\ranad\\.gemini\\antigravity\\brain\\1e883c56-1b34-4c24-950f-9c05178cff01";

function findMongod() {
  const candidates = [
    "C:\\Program Files\\MongoDB\\Server\\8.3\\bin\\mongod.exe",
    "C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe",
    "C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe",
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function runStep(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit", shell: true, env });
    child.on("exit", (c) => (c === 0 ? resolve() : reject(new Error(`exit ${c}`))));
    child.on("error", reject);
  });
}

async function waitForHttp(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

async function main() {
  const systemBinary = findMongod();
  const mongod = await MongoMemoryServer.create(
    systemBinary ? { binary: { systemBinary } } : undefined,
  );
  const env = {
    ...process.env,
    MONGODB_URI: mongod.getUri(),
    AUTH_URL: "http://127.0.0.1:3005",
    NEXTAUTH_URL: "http://127.0.0.1:3005",
    NEXT_PUBLIC_APP_URL: "http://127.0.0.1:3005",
    AUTH_SECRET: crypto.randomBytes(32).toString("hex"),
    CRON_SECRET: crypto.randomBytes(32).toString("hex"),
    FIELD_ENCRYPTION_KEYS: `v1=${crypto.randomBytes(32).toString("hex")}`,
  };

  async function signIn(page, email) {
    await page.goto("http://127.0.0.1:3005/login");
    await page.getByLabel("University Email").fill(email);
    await page.getByLabel("Password").fill("CampusUser123!");
    await page.getByRole("main").getByRole("button", { name: /^Sign In$/i }).click();
    await page.waitForURL(/\/board/);
  }
  let nextProc = null;
  let browser = null;

  try {
    await runStep("npm", ["run", "seed"], env);
    nextProc = spawn(
      process.execPath,
      [path.resolve("node_modules/next/dist/bin/next"), "start", "-p", "3005", "-H", "127.0.0.1"],
      {
        stdio: "ignore",
        env,
      },
    );
    await waitForHttp("http://127.0.0.1:3005/api/health", 45000);

    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

    // 1. Landing Page
    await page.goto("http://127.0.0.1:3005/");
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "01-landing.png"), fullPage: true });

    // 2. Public Redacted Board + Hotspot Map
    await page.goto("http://127.0.0.1:3005/board");
    await page.waitForSelector("h1");
    await page.waitForTimeout(800);
    await page.getByRole("button", { name: /Campus Hotspot Map/i }).click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "02-public-board.png"), fullPage: true });

    // 3. Login Page
    await page.goto("http://127.0.0.1:3005/login");
    await page.waitForSelector("h2");
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "03-login-demo.png"), fullPage: true });

    // 4. Student Matches Page
    await signIn(page, "student@lpu.in");
    await page.goto("http://127.0.0.1:3005/matches");
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "04-matches.png"), fullPage: true });

    // 5. Security Console + Custody Timeline
    await signIn(page, "security@lpu.in");
    await page.goto("http://127.0.0.1:3005/security");
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "05-security-console.png"), fullPage: true });

    const custodyLink = page.getByRole("link", { name: "Custody Chain" }).first();
    const custodyHref = await custodyLink.getAttribute("href");
    if (custodyHref) {
      await page.goto(`http://127.0.0.1:3005${custodyHref}`);
      await page.waitForTimeout(1000);
      await page.screenshot({ path: path.join(ARTIFACT_DIR, "06-custody-timeline.png"), fullPage: true });
    }

    // 6. Admin Analytics Dashboard
    await signIn(page, "admin@lpu.in");
    await page.goto("http://127.0.0.1:3005/admin");
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "07-admin-dashboard.png"), fullPage: true });

    console.log("Captured all 7 verification screenshots.");
  } finally {
    if (browser) await browser.close();
    if (nextProc && nextProc.pid) {
      try {
        if (process.platform === "win32") execSync(`taskkill /pid ${nextProc.pid} /T /F`, { stdio: "ignore" });
        else nextProc.kill("SIGTERM");
      } catch {
        // ignore
      }
    }
    await Promise.race([
      mongod.stop({ doCleanup: true, force: true }),
      new Promise((r) => setTimeout(r, 3000)),
    ]);
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
