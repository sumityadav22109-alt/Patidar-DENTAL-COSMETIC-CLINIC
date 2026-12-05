import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "@playwright/test";

const port = 4174;
const url = `http://127.0.0.1:${port}/index.html`;
const server = spawn("python", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], {
  stdio: "ignore",
});

try {
  await waitForServer(url);
  const chromePath = chromium.executablePath();
  const lighthouse = spawn(
    process.execPath,
    [
      "node_modules/lighthouse/cli/index.js",
      url,
      "--form-factor=mobile",
      "--only-categories=performance,accessibility,best-practices,seo",
      "--output=json",
      "--output-path=stdout",
      "--quiet",
    ],
    {
      env: { ...process.env, CHROME_PATH: chromePath },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  const chunks = [];
  lighthouse.stdout.on("data", (chunk) => chunks.push(chunk));
  const [exitCode] = await once(lighthouse, "exit");
  if (exitCode !== 0) throw new Error(`Lighthouse exited with status ${exitCode}.`);

  const report = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  const scores = Object.fromEntries(
    ["performance", "accessibility", "best-practices", "seo"].map((category) => [
      category,
      Math.round(report.categories[category].score * 100),
    ]),
  );
  console.log(JSON.stringify(scores, null, 2));
  const belowTarget = Object.entries(scores).filter(([, score]) => score < 90);
  if (belowTarget.length) {
    throw new Error(`Lighthouse categories below 90: ${belowTarget.map(([name]) => name).join(", ")}.`);
  }
} finally {
  server.kill();
}

async function waitForServer(targetUrl) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      const response = await fetch(targetUrl);
      if (response.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error("The local static server did not start.");
}
