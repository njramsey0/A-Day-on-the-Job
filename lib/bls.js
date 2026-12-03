// BLS Occupational Employment and Wage Statistics (OEWS): the national pay figures the
// BLS Occupational Outlook Handbook reports. Used by scripts/fetch-wages.js.
import { config } from "./config.js";
import { fetchJson } from "./http.js";

// Series: OEU + N (national) + 0000000 (area) + 000000 (all industries) + SOC + datatype
// Datatypes: 12 = annual 25th percentile, 13 = annual median, 14 = annual 75th percentile
export const DATATYPES = { p25: "12", median: "13", p75: "14" };
export const socOf = (onetCode) => String(onetCode).slice(0, 7).replace("-", "");
export const seriesId = (soc6, dt) => `OEUN0000000000000${soc6}${dt}`;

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
    const key = Object.keys(DATATYPES).find((k) => DATATYPES[k] === dt);
    const latest = (s.data || []).find((d) => d.period === "A01") || (s.data || [])[0];
    if (!key || !latest) continue;
    out[soc6] ||= { year: Number(latest.year) || null };
    // BLS publishes non-numeric markers ("-", "*") for top-coded or suppressed values.
    out[soc6][key] = num(latest.value);
    if (latest.value && !num(latest.value) && key !== "p25") out[soc6][key + "TopCoded"] = true;
  }
  return out;
}

/** Calls the BLS API for up to 25 (v1, no key) or 50 (v2, key) series. Throws on refusal. */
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

/** "$62k to $98k" style text for the page, or null when BLS has no figures. */
export function payText(w) {
  if (!w || !(w.median || w.p25)) return null;
  const k = (n) => `$${Math.round(n / 1000)}k`;
  if (w.p25 && w.p75) return `${k(w.p25)} to ${k(w.p75)}`;
  if (w.p25) return `${k(w.p25)}+`;
  return k(w.median);
}
