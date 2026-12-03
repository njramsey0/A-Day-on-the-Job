// Certification catalog plus the latest link-check results.
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./config.js";

const CATALOG = JSON.parse(fs.readFileSync(path.join(ROOT, "data/certs.json"), "utf8")).certs;
const BY_ID = new Map(CATALOG.map(c => [c.id, c]));

let linkReport = {};
function loadReport() {
  try { linkReport = JSON.parse(fs.readFileSync(path.join(ROOT, "data/link-report.json"), "utf8")).results || {}; }
  catch { linkReport = {}; }
}
loadReport();
fs.watchFile(path.join(ROOT, "data/link-report.json"), { interval: 10000 }, loadReport).unref(); // pick up new link checks without a restart

export const linkStatus = (url) => linkReport[url]?.status || "unchecked";
const usable = (c) => linkStatus(c.url) !== "broken";

/** How well a catalog entry fits an O*NET code: length of the longest matching SOC prefix (0 = no fit). */
function specificity(cert, code) {
  let best = 0;
  for (const p of cert.match) if (code.startsWith(p)) best = Math.max(best, p.length);
  return best;
}

/** Catalog entries that fit the occupation, most specific first. Broken links are excluded. */
export function candidatesFor(code, limit = 12) {
  return CATALOG
    .map(c => ({ c, s: specificity(c, code) }))
    .filter(x => x.s > 0 && usable(x.c))
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map(x => x.c);
}

export function getCert(id) {
  const c = BY_ID.get(id);
  return c && usable(c) ? c : null;
}

export function brokenCerts() {
  return CATALOG.filter(c => !usable(c)).map(c => ({ id: c.id, name: c.name, url: c.url }));
}
