// Annual pay from the BLS Occupational Employment and Wage Statistics (OEWS) survey, the same
// national figures the BLS Occupational Outlook Handbook reports.
// Lookup order: data/wages.json (bulk file from `npm run data:wages`) -> disk cache -> live BLS API (then cached).
import fs from "node:fs";
import path from "node:path";
import { ROOT, config } from "./config.js";
import { fetchJson } from "./lib/http.js";
import { cacheGet, cacheSet, once } from "./lib/cache.js";

// OEWS series: OEU + N (national) + 0000000 (area) + 000000 (all industries) + SOC + datatype
// Datatypes: 12 = annual 25th percentile, 13 = annual median, 14 = annual 75th percentile
export const DATATYPES = { p25: "12", median: "13", p75: "14" };
export const socOf = (onetCode) => String(onetCode).slice(0, 7).replace("-", "");
export const seriesId = (soc6, dt) => `OEUN0000000000000${soc6}${dt}`;

const bulkFile = path.join(ROOT, "data/wages.json");
let bulk = {};
try { bulk = JSON.parse(fs.readFileSync(bulkFile, "utf8")).wages || {}; } catch { /* optional file */ }

let blockedUntil = 0; // set when BLS says the daily limit is reached

function num(v) {
  const n = Number(String(v).replace(/[,$]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Parses a BLS timeseries response into { [soc6]: { p25, median, p75, year } }. */
export function parseBls(json) {
  const out = {};
  for (const s of json?.Results?.series || []) {
    const id = s.seriesID || "";
    const soc6 = id.slice(17, 23);
    const dt = id.slice(23, 25);
    const key = Object.keys(DATATYPES).find(k => DATATYPES[k] === dt);
    const latest = (s.data || []).find(d => d.period === "A01") || (s.data || [])[0];
    if (!key || !latest) continue;
    out[soc6] ||= { year: Number(latest.year) || null };
    // BLS publishes non-numeric markers ("-", "*") for top-coded or suppressed values.
    out[soc6][key] = num(latest.value);
    if (latest.value && !num(latest.value) && key !== "p25") out[soc6][key + "TopCoded"] = true;
  }
  return out;
}

/** Calls the BLS API for up to 25 (v1) or 50 (v2) series. Throws on refusal. */
export async function fetchBls(series) {
  const v2 = !!config.blsKey;
  const url = `https://api.bls.gov/publicAPI/${v2 ? "v2" : "v1"}/timeseries/data/`;
  const body = { seriesid: series, ...(v2 ? { registrationkey: config.blsKey, latest: true } : {}) };
  const json = await fetchJson(url, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" }, timeoutMs: 20000 });
  if (json.status !== "REQUEST_SUCCEEDED") {
    const msg = (json.message || []).join(" ") || json.status;
    const err = new Error(`BLS: ${msg}`);
    err.limit = /threshold|limit/i.test(msg);
    throw err;
  }
  return json;
}

function format(w) {
  if (!w || !(w.median || w.medianTopCoded)) return null;
  const k = (n) => `$${Math.round(n / 1000)}k`;
  let text;
  if (w.p25 && w.p75) text = `${k(w.p25)} to ${k(w.p75)}`;
  else if (w.p25) text = `${k(w.p25)}+`;
  else text = k(w.median);
  return { p25: w.p25, median: w.median, p75: w.p75, year: w.year, text, source: "BLS OEWS", note: `Middle 50% of US workers${w.year ? `, ${w.year}` : ""}` };
}

/** Returns formatted pay for an O*NET code, or null if BLS has no figures (or cannot be reached right now). */
export async function getPay(onetCode) {
  const soc6 = socOf(onetCode);
  if (bulk[soc6]) return format(bulk[soc6]);
  const cached = cacheGet("wages", soc6);
  if (cached && (cached.median || Date.now() - cached.fetchedAt < 7 * 864e5)) return format(cached);
  if (Date.now() < blockedUntil) return null;
  return once(`wages:${soc6}`, async () => {
    try {
      const json = await fetchBls(Object.values(DATATYPES).map(dt => seriesId(soc6, dt)));
      const w = parseBls(json)[soc6] || {};
      cacheSet("wages", soc6, { ...w, fetchedAt: Date.now() });
      return format(w);
    } catch (e) {
      if (e.limit) blockedUntil = Date.now() + 3 * 3600e3;
      console.warn(`[wages] ${soc6}: ${e.message}`);
      return null;
    }
  });
}
