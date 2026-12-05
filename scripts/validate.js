import { readFile } from "node:fs/promises";

const requiredFiles = [
  "index.html",
  "privacy.html",
  "terms.html",
  "404.html",
  "site-config.js",
  "database.rules.json",
  "vercel.json",
  ".env.example",
];

for (const path of requiredFiles) {
  await readFile(new URL(`../${path}`, import.meta.url));
}

const rules = JSON.parse(await readFile(new URL("../database.rules.json", import.meta.url), "utf8"));
if (rules.rules[".read"] !== false || rules.rules[".write"] !== false) {
  throw new Error("Realtime Database client access must remain disabled; use the authenticated API.");
}

const { siteConfig } = await import("../site-config.js");
if (siteConfig.treatments.length !== 8) {
  throw new Error("The clinic content config must include all eight requested treatments.");
}
if (siteConfig.hours.days.length !== 7 || siteConfig.hours.days.some((day) => !day.en || !day.hi)) {
  throw new Error("The clinic content config must provide bilingual entries for all seven weekdays.");
}
if (siteConfig.treatments.some((treatment) => !treatment.en || !treatment.hi || !treatment.descriptionEn || !treatment.descriptionHi)) {
  throw new Error("Every configured treatment needs English and Hindi names and descriptions.");
}

console.log(`Validated ${requiredFiles.length} required files, all treatments, weekly hours, and private database rules.`);
