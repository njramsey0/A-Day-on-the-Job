// Builds the compact occupation index the server loads at startup from the raw O*NET tables.
//   data/occupations.json  per-occupation title, description, top tasks, technologies, skills
//   data/titles.json       ~60k alternate job titles mapped to occupation codes (for matching)
// Usage: npm run data:onet   (downloads, then runs this)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readCsvObjects } from "../server/lib/csv.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const raw = (f) => path.join(root, "data/raw/onet", f);
const version = fs.existsSync(raw("VERSION")) ? fs.readFileSync(raw("VERSION"), "utf8").trim() : "unknown";
const CODE = "O*NET-SOC Code";

const MAX_TASKS = 6;

// "Monitor patient conditions during treatments, procedures, or activities" -> "Monitor patient conditions"
function shortLabel(s) {
  const m = s.match(/^(.{12,}?)\s(?:to|during|for|in order to|according to|using|with|from|by|at|on)\s/);
  let out = m ? m[1] : s;
  out = out.replace(/,\s*$/, "");
  if (out.length > 48) out = out.slice(0, out.lastIndexOf(" ", 46));
  return out.replace(/(\s+(or|and|of|the|for|to|with|in|a|an|on|other))+$/i, "").replace(/,$/, "");
}
const MAX_TECH = 8;

console.log(`Building occupation index from O*NET ${version}`);

// Occupations
const occ = {};
for (const r of readCsvObjects(raw("occupation_data.csv"))) {
  occ[r[CODE]] = { t: r.Title, d: r.Description, z: null, tasks: [], tech: [], skills: [] };
}
for (const r of readCsvObjects(raw("job_zones.csv"))) if (occ[r[CODE]]) occ[r[CODE]].z = Number(r["Job Zone"]);

// Task importance (IM scale, 1-5)
const importance = new Map();
for (const r of readCsvObjects(raw("task_ratings.csv"))) {
  if (r["Scale ID"] === "IM") importance.set(r["Task ID"], Number(r["Data Value"]));
}
// First DWA (short activity label) for each task
const dwa = new Map();
for (const r of readCsvObjects(raw("tasks_to_dwas.csv"))) {
  if (!dwa.has(r["Task ID"])) dwa.set(r["Task ID"], r["DWA Element Name"].replace(/\.$/, ""));
}
const tasksBy = new Map();
for (const r of readCsvObjects(raw("task_statements.csv"))) {
  if (!occ[r[CODE]]) continue;
  if (!tasksBy.has(r[CODE])) tasksBy.set(r[CODE], []);
  tasksBy.get(r[CODE]).push({
    id: r["Task ID"], task: r.Task, core: r["Task Type"] !== "Supplemental",
    im: importance.get(r["Task ID"]) ?? 0, dwa: dwa.get(r["Task ID"]) || null,
  });
}
for (const [code, list] of tasksBy) {
  list.sort((a, b) => (b.core - a.core) || (b.im - a.im));
  const seen = new Set();
  const picked = [];
  for (const t of list) {
    const label = shortLabel(t.dwa || t.task.split(/[,;]/)[0]);
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push([label, t.task]);
    if (picked.length >= MAX_TASKS) break;
  }
  occ[code].tasks = picked;
}

// Technologies: only tools O*NET flags as In Demand or Hot Technology (unflagged entries are mostly obscure
// product names). Among those, tools that are distinctive to the occupation come first.
const techRows = readCsvObjects(raw("software_skills.csv")).filter(r => occ[r[CODE]]);
const techDf = new Map();
for (const r of techRows) techDf.set(r["Workplace Example"], (techDf.get(r["Workplace Example"]) || 0) + 1);
const nOcc = Object.keys(occ).length;
const techBy = new Map();
for (const r of techRows) {
  if (r["In Demand"] !== "Y" && r["Hot Technology"] !== "Y") continue;
  const name = r["Workplace Example"];
  if (techDf.get(name) > nOcc * 0.2) continue; // generic office tools (Word, Outlook, Windows...)
  if (!techBy.has(r[CODE])) techBy.set(r[CODE], []);
  const score = Math.log(nOcc / techDf.get(name)) + (r["In Demand"] === "Y" ? 1 : 0);
  techBy.get(r[CODE]).push({ name, score });
}
// Tool categories (e.g. "Point of sale POS software") used to fill thin chip lists
const GENERIC_CATEGORY = /^(Office suite|Word processing|Spreadsheet|Electronic mail|Operating system|Data base user interface|Presentation|Calendar|Web browser|Desktop communications|Video conferencing|Document management|Instant messaging|Internet browser|Cloud-based data access)/i;
const catBy = new Map();
for (const r of techRows) {
  if (GENERIC_CATEGORY.test(r["Element Name"])) continue;
  if (!catBy.has(r[CODE])) catBy.set(r[CODE], new Map());
  const m = catBy.get(r[CODE]);
  m.set(r["Element Name"], (m.get(r["Element Name"]) || 0) + 1);
}
const categories = (code) => [...(catBy.get(code) || new Map())].sort((a, b) => b[1] - a[1]).map(x => x[0]);

for (const [code, list] of techBy) {
  list.sort((a, b) => b.score - a.score);
  const seen = new Set();
  occ[code].tech = list.filter(x => !seen.has(x.name) && seen.add(x.name)).slice(0, MAX_TECH).map(x => x.name);
}

// Technical skills (O*NET 2.B.3.*) and knowledge areas (2.C.*) rated important (IM >= 3 of 5)
function topRated(file, prefix, min, max) {
  const by = new Map();
  for (const r of readCsvObjects(raw(file))) {
    if (!occ[r[CODE]] || r["Scale ID"] !== "IM" || !r["Element ID"].startsWith(prefix)) continue;
    const v = Number(r["Data Value"]);
    if (v < min) continue;
    if (!by.has(r[CODE])) by.set(r[CODE], []);
    by.get(r[CODE]).push([r["Element Name"], v]);
  }
  for (const list of by.values()) list.sort((a, b) => b[1] - a[1]);
  return (code) => (by.get(code) || []).slice(0, max).map(x => x[0]);
}
const techSkills = topRated("transferable_skills.csv", "2.B.3", 3, 4);
const knowledge = topRated("knowledge.csv", "2.C", 3, 4);
const GENERIC_KNOWLEDGE = new Set(["English Language", "Customer and Personal Service", "Mathematics"]);

// Skill chips: 4 flagged tools, then technical skills, then knowledge areas, up to 8 total
for (const [code, o] of Object.entries(occ)) {
  const chips = [...o.tech.slice(0, 4), ...techSkills(code), ...knowledge(code).filter(k => !GENERIC_KNOWLEDGE.has(k))];
  o.skills = [...new Set(chips)].slice(0, 8);
  if (o.skills.length < 5) o.skills = [...new Set([...o.skills, ...categories(code), ...knowledge(code)])].slice(0, 6);
  delete o.tech;
}

// Keep only occupations with task data (O*NET "All Other" codes have none)
const occupations = {};
for (const [code, o] of Object.entries(occ)) if (o.tasks.length) occupations[code] = o;

// Title index: [title, code, weight]  weight 3 = official title, 2 = reported title, 1 = alternate title
const titles = new Map();
const addTitle = (title, code, w) => {
  if (!occupations[code] || !title) return;
  const key = title.trim().toLowerCase() + "\u0000" + code;
  const prev = titles.get(key);
  if (!prev || prev[2] < w) titles.set(key, [title.trim(), code, w]);
};
for (const [code, o] of Object.entries(occupations)) addTitle(o.t, code, 3);
for (const r of readCsvObjects(raw("sample_of_reported_titles.csv"))) addTitle(r["Reported Job Title"], r[CODE], 2);
for (const r of readCsvObjects(raw("job_titles.csv"))) {
  addTitle(r["Job Title"], r[CODE], 1);
  if (r["Short Title"]) addTitle(r["Short Title"], r[CODE], 1);
}

fs.writeFileSync(path.join(root, "data/occupations.json"), JSON.stringify({ version, occupations }));
fs.writeFileSync(path.join(root, "data/titles.json"), JSON.stringify({ version, titles: [...titles.values()] }));
console.log(`Wrote ${Object.keys(occupations).length} occupations and ${titles.size} titles.`);
