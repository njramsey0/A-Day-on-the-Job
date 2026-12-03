// Assembles the static site data in public/data from the build outputs in data/.
//   public/data/careers.json        one summary per career (title, field, preparation, interests, pay, blurb)
//   public/data/details/<group>.json full career pages, split by SOC major group so a page loads ~50 KB
//   public/data/titles.json         alternate job titles for search: [title, career index]
//   public/data/meta.json           sources, versions and build date
// Usage: npm run build   (runs generate first)
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "../lib/config.js";
import { payText, socOf } from "../lib/bls.js";
import { getCert, linkStatus } from "../lib/certs.js";

const read = (f, fallback) => {
  const p = path.join(ROOT, f);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : fallback;
};
const onet = read("data/onet.json");
const titles = read("data/titles.json");
const generated = read("data/generated.json", {});
const wagesFile = read("data/wages.json", { wages: {} });
const wages = wagesFile.wages || {};
if (!onet) throw new Error("data/onet.json is missing. Run `npm run data:onet` first.");

// SOC major groups, grouped into fields a newcomer would recognize
export const FIELDS = {
  "11": "Management", "13": "Business and finance", "15": "Computers and math", "17": "Engineering",
  "19": "Science", "21": "Community and social services", "23": "Law", "25": "Education",
  "27": "Arts, design and media", "29": "Healthcare", "31": "Healthcare", "33": "Protective services",
  "35": "Food and hospitality", "37": "Building and grounds", "39": "Personal care and service",
  "41": "Sales", "43": "Office and administration", "45": "Farming, fishing and forestry",
  "47": "Skilled trades", "49": "Skilled trades", "51": "Production and manufacturing",
  "53": "Transportation", "55": "Military",
};
const PREP = { 2: "Little or no preparation", 3: "Some training", 4: "Bachelor's degree", 5: "Graduate degree" };

const firstSentence = (s) => (s.match(/^.+?[.!?](?=\s|$)/) || [s])[0];
const blurb = (d) => {
  const s = firstSentence(d);
  return s.length <= 170 ? s : s.slice(0, s.lastIndexOf(" ", 165)) + "…";
};
// "Dental Hygienist" is not worth showing as another name for "Dental Hygienists"
const sameTitle = (a, b) => { const x = a.toLowerCase(), y = b.toLowerCase(); return x === y || x + "s" === y || x + "es" === y; };
const anchorCode = (code) => code.replace(".", "-"); // 29-1141.00 -> 29-1141-00 (plain hash on every host)

const codes = Object.keys(onet.occupations).sort((a, b) => onet.occupations[a].t.localeCompare(onet.occupations[b].t));
const index = new Map(codes.map((c, i) => [c, i]));

const careers = [];
const details = {};
let noCerts = 0, withPay = 0;
for (const code of codes) {
  const o = onet.occupations[code];
  const group = code.slice(0, 2);
  const w = wages[socOf(code)];
  const pay = payText(w);
  if (pay) withPay++;
  careers.push({ id: anchorCode(code), t: o.t, f: FIELDS[group] || "Other", z: o.z, i: o.interests, p: pay, b: blurb(o.d) });

  const g = generated[code];
  const certs = (g?.certs || []).map(({ id, why }) => {
    const c = getCert(id); // null when the link is broken
    return c && { name: c.name, provider: c.provider, url: c.url, why: why || c.note, link: linkStatus(c.url) };
  }).filter(Boolean);
  if (!certs.length) noCerts++;

  (details[group] ||= {})[anchorCode(code)] = {
    d: o.d, also: o.also.filter((a) => !sameTitle(a, o.t)), tasks: o.tasks, skills: o.skills, edu: o.edu,
    rel: o.rel.map((r) => anchorCode(r)),
    day: g?.day || [], certs,
    pay: w && pay ? { text: pay, median: w.median, year: w.year } : null,
  };
}

// Search titles: alternate and reported titles only (official titles are already in careers.json),
// one entry per title per career, skipping near-duplicates of the official title.
const seen = new Set();
const searchTitles = [];
for (const [title, code, weight] of titles.titles) {
  const i = index.get(code);
  if (i === undefined || weight === 3) continue;
  const key = title.toLowerCase() + "\u0000" + i;
  if (seen.has(key) || title.toLowerCase() === onet.occupations[code].t.toLowerCase()) continue;
  seen.add(key);
  searchTitles.push(weight === 2 ? [title, i, 1] : [title, i]); // 1 = a title workers themselves report
}

const out = path.join(ROOT, "public/data");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, "details"), { recursive: true });
const write = (f, v) => fs.writeFileSync(path.join(out, f), JSON.stringify(v));
write("careers.json", careers);
for (const [group, v] of Object.entries(details)) write(`details/${group}.json`, v);
write("titles.json", searchTitles);
const gens = Object.values(generated);
write("meta.json", {
  builtAt: new Date().toISOString(),
  onetVersion: onet.version,
  careers: careers.length,
  payYear: Object.values(wages)[0]?.year || null,
  withPay,
  scenesBy: { claude: gens.filter((g) => g.generator === "claude").length, template: gens.filter((g) => g.generator === "template").length },
  fields: [...new Set(Object.values(FIELDS))],
  // Preparation levels: what experience, education and training each level usually means (O*NET Job Zones)
  prep: Object.fromEntries(Object.entries(PREP).map(([z, level]) => [z, { level, ...onet.zones[z] }])),
});

const size = (f) => (fs.statSync(path.join(out, f)).size / 1024).toFixed(0) + " KB";
console.log(`Wrote public/data: ${careers.length} careers (${size("careers.json")}), ${Object.keys(details).length} detail files, ` +
  `${searchTitles.length} search titles (${size("titles.json")}). Pay for ${withPay}; ${noCerts} careers without a certification.`);
if (!withPay) console.log("No pay data yet: run `npm run data:wages` (free; set BLS_API_KEY for a higher daily limit), then build again.");
