// Builds a static copy of the site with today's listings and every job page built in, for hosts that only
// serve files (no Node). Output: snapshot/  (open it through any static file server).
// Usage: npm run snapshot
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "../server/config.js";
import { loadSaved, ensureFresh, searchJobs, sourceStatus } from "../server/sources/index.js";
import { getOccupation, matchTitle } from "../server/occupations.js";
import { getPay } from "../server/wages.js";
import { getDayAndCerts } from "../server/generate/index.js";

const out = path.join(ROOT, "snapshot");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, "data"), { recursive: true });
fs.cpSync(path.join(ROOT, "public/css"), path.join(out, "css"), { recursive: true });
fs.cpSync(path.join(ROOT, "public/js"), path.join(out, "js"), { recursive: true });
const html = fs.readFileSync(path.join(ROOT, "public/index.html"), "utf8")
  .replace("<title>", '<meta name="job-day-mode" content="snapshot">\n<title>');
fs.writeFileSync(path.join(out, "index.html"), html);

loadSaved();
await ensureFresh();
const all = searchJobs({ limit: 100000 }).jobs;

const occ = {};
const jobs = [];
let n = 0;
for (const j of all) {
  jobs.push({
    id: `s:${++n}`, title: j.title, company: j.company, location: j.location, type: j.type, url: j.url,
    sourceName: j.sourceName, sourceUrl: j.sourceUrl, salaryText: j.salaryText, field: j.field, occupation: j.occupation,
  });
  const code = j.occupation?.code;
  if (!code || occ[code]) continue;
  const o = getOccupation(code);
  const gen = await getDayAndCerts(matchTitle(o.title)?.normalized || o.title, o, o.title);
  occ[code] = {
    title: o.title, description: o.description, field: o.field, onetUrl: o.onetUrl,
    tasks: o.tasks, skills: o.skills, day: gen.day, certs: gen.certs, generator: gen.generator,
    pay: await getPay(code),
  };
}

const writeLines = (file, arr) => fs.writeFileSync(path.join(out, "data", file), "[\n" + arr.map((x) => JSON.stringify(x)).join(",\n") + "\n]\n");
writeLines("jobs.json", jobs);
fs.writeFileSync(path.join(out, "data/occupations.json"), JSON.stringify(occ));
fs.writeFileSync(path.join(out, "data/meta.json"), JSON.stringify({ builtAt: new Date().toISOString(), sources: sourceStatus().filter((s) => s.ok) }));

const kb = (f) => Math.round(fs.statSync(path.join(out, "data", f)).size / 1024);
console.log(`Snapshot: ${jobs.length} jobs, ${Object.keys(occ).length} occupations (jobs.json ${kb("jobs.json")} KB, occupations.json ${kb("occupations.json")} KB)`);
console.log(`Pay figures included for ${Object.values(occ).filter((o) => o.pay).length} occupations.`);
