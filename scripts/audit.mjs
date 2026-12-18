import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const REPORTS_DIR = path.join(process.cwd(), "reports");
const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const BASE_URL = "http://127.0.0.1:3000";

const PAGES = [
  { slug: "home", path: "/" },
  { slug: "library", path: "/library" },
  { slug: "privacy", path: "/privacy" },
  { slug: "terms", path: "/terms" },
  { slug: "contact", path: "/contact" },
];

async function waitForServer(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {
      // Wait and retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function summarizeReport(slug, reportPath) {
  const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
  const cats = Object.fromEntries(
    Object.entries(report.categories).map(([k, v]) => [
      k,
      Math.round((v.score ?? 0) * 100),
    ])
  );

  const audits = Object.values(report.audits)
    .filter(
      (a) =>
        a.score !== null &&
        a.score < 1 &&
        a.scoreDisplayMode !== "notApplicable" &&
        a.scoreDisplayMode !== "manual"
    )
    .sort((a, b) => (a.score ?? 1) - (b.score ?? 1))
    .slice(0, 6)
    .map((a) => ({
      id: a.id,
      title: a.title,
      score: Math.round((a.score ?? 0) * 100),
      displayValue: a.displayValue ?? null,
    }));

  return {
    slug,
    scores: cats,
    cls: report.audits["cumulative-layout-shift"]?.displayValue ?? null,
    topIssues: audits,
  };
}

async function main() {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  const isWindows = process.platform === "win32";
  const server = spawn(
    isWindows ? "cmd.exe" : "npm",
    isWindows ? ["/c", "npm", "start"] : ["start"],
    {
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, PORT: "3000", HOSTNAME: "127.0.0.1" },
    }
  );

  try {
    const firstRes = await waitForServer(`${BASE_URL}/`);
    console.log("=== Security Headers on GET / ===");
    for (const h of [
      "x-content-type-options",
      "referrer-policy",
      "x-frame-options",
      "permissions-policy",
      "content-security-policy-report-only",
      "cache-control",
    ]) {
      console.log(`${h}: ${firstRes.headers.get(h)}`);
    }

    const summaries = [];
    for (const page of PAGES) {
      const outPath = path.join(REPORTS_DIR, `lh-${page.slug}.json`);
      console.log(`Running Lighthouse mobile on ${page.path}...`);
      execFileSync(
        isWindows ? "cmd.exe" : "npx",
        [
          ...(isWindows ? ["/c", "npx"] : []),
          "--yes",
          "lighthouse",
          `${BASE_URL}${page.path}`,
          `--chrome-path=${CHROME_PATH}`,
          "--chrome-flags=--headless=new --no-sandbox --disable-gpu",
          "--output=json",
          `--output-path=${outPath}`,
          "--only-categories=performance,accessibility,best-practices,seo",
          "--quiet",
        ],
        { stdio: "inherit" }
      );
      summaries.push(summarizeReport(page.slug, outPath));
    }

    console.log("=== LIGHTHOUSE MOBILE SUMMARY ===");
    console.log(JSON.stringify(summaries, null, 2));
  } finally {
    if (isWindows && server.pid) {
      try {
        execFileSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], {
          stdio: "ignore",
        });
      } catch {
        server.kill();
      }
    } else {
      server.kill();
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
