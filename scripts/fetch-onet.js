// Downloads the O*NET database tables this app uses (free, no key, CC BY 4.0).
// Usage: npm run data:onet   (or ONET_VERSION=31_0 node scripts/fetch-onet.js)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const version = process.env.ONET_VERSION || "31_0";
const outDir = path.join(root, "data/raw/onet");
const TABLES = [
  "occupation_data", "job_titles", "sample_of_reported_titles", "task_statements",
  "task_ratings", "tasks_to_dwas", "software_skills", "transferable_skills", "knowledge", "job_zones",
  "job_zone_reference", "education", "career_interest_types", "related_occupations",
];

fs.mkdirSync(outDir, { recursive: true });
for (const t of TABLES) {
  const url = `https://www.onetcenter.org/dl_files/database/db_${version}_csv/${t}.csv`;
  process.stdout.write(`Downloading ${t}.csv ... `);
  const res = await fetch(url, { headers: { "User-Agent": "job-day-data-builder/1.0" } });
  if (!res.ok) { console.error(`failed (HTTP ${res.status})`); process.exit(1); }
  fs.writeFileSync(path.join(outDir, `${t}.csv`), Buffer.from(await res.arrayBuffer()));
  console.log("ok");
}
fs.writeFileSync(path.join(outDir, "VERSION"), version.replace("_", "."));
console.log(`Saved O*NET ${version.replace("_", ".")} tables to ${path.relative(root, outDir)}`);
