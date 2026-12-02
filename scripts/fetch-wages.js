// Downloads BLS OEWS pay for every occupation in data/occupations.json into data/wages.json,
// so the site never needs to call BLS at runtime. Safe to re-run: it resumes where it stopped.
// Without a key BLS allows 25 requests/day (25 series each); set BLS_API_KEY (free) for 500/day.
import fs from "node:fs";
import path from "node:path";
import { ROOT, config } from "../server/config.js";
import { fetchBls, parseBls, seriesId, socOf, DATATYPES } from "../server/wages.js";

const occ = JSON.parse(fs.readFileSync(path.join(ROOT, "data/occupations.json"), "utf8")).occupations;
const file = path.join(ROOT, "data/wages.json");
const data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { wages: {}, missing: [] };
const missing = new Set(data.missing);

const socs = [...new Set(Object.keys(occ).map(socOf))].filter(s => !data.wages[s] && !missing.has(s));
const perReq = config.blsKey ? 50 : 25;
const socsPerReq = Math.floor(perReq / Object.keys(DATATYPES).length);
console.log(`${socs.length} occupations to fetch, ${socsPerReq} per request (${config.blsKey ? "v2 with key" : "v1 without key"})`);

for (let i = 0; i < socs.length; i += socsPerReq) {
  const batch = socs.slice(i, i + socsPerReq);
  try {
    const parsed = parseBls(await fetchBls(batch.flatMap(s => Object.values(DATATYPES).map(dt => seriesId(s, dt)))));
    for (const s of batch) {
      if (parsed[s]?.median || parsed[s]?.p25) data.wages[s] = parsed[s];
      else missing.add(s);
    }
  } catch (e) {
    console.error(`\nStopped: ${e.message}`);
    if (e.limit) console.error("Daily BLS limit reached. Run this again tomorrow, or set BLS_API_KEY (free at https://data.bls.gov/registrationEngine/).");
    break;
  } finally {
    data.missing = [...missing];
    data.updatedAt = new Date().toISOString();
    fs.writeFileSync(file, JSON.stringify(data));
  }
  process.stdout.write(`\r${Object.keys(data.wages).length} occupations with pay data`);
}
console.log(`\nSaved ${path.relative(ROOT, file)}`);
