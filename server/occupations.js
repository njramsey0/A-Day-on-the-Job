// Matches free-form job titles to O*NET occupations using the ~50k O*NET title index.
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./config.js";
import { normalizeTitle, tokens } from "./lib/text.js";

const occData = JSON.parse(fs.readFileSync(path.join(ROOT, "data/occupations.json"), "utf8"));
const titleData = JSON.parse(fs.readFileSync(path.join(ROOT, "data/titles.json"), "utf8"));

export const ONET_VERSION = occData.version;
export const OCCUPATIONS = occData.occupations;

// SOC major groups mapped to the short field names used by the filter chips.
const FIELDS = {
  "11": "Management", "13": "Business", "15": "Technology", "17": "Engineering", "19": "Science",
  "21": "Community service", "23": "Legal", "25": "Education", "27": "Creative", "29": "Healthcare",
  "31": "Healthcare", "33": "Protective service", "35": "Food service", "37": "Building and grounds",
  "39": "Personal care", "41": "Sales", "43": "Office support", "45": "Farming", "47": "Skilled trades",
  "49": "Skilled trades", "51": "Production", "53": "Transportation", "55": "Military",
};
export const fieldFor = (code) => FIELDS[String(code).slice(0, 2)] || "Other";

// Build the inverted index: token -> list of entry indexes.
const entries = [];     // { code, w, toks:Set, idfSum }
const exact = new Map(); // normalized title -> [{ code, w }, ...]
const postings = new Map();
for (const [title, code, w] of titleData.titles) {
  const norm = normalizeTitle(title);
  const toks = new Set(tokens(norm));
  if (!toks.size) continue;
  if (!exact.has(norm)) exact.set(norm, []);
  exact.get(norm).push({ code, w });
  const idx = entries.push({ code, w, toks }) - 1;
  for (const t of toks) {
    if (!postings.has(t)) postings.set(t, []);
    postings.get(t).push(idx);
  }
}
const N = entries.length;
const idf = (t) => Math.log(1 + N / ((postings.get(t)?.length || 0) + 1));
for (const e of entries) e.idfSum = [...e.toks].reduce((s, t) => s + idf(t), 0);

const memo = new Map();

/**
 * Returns { code, title, confidence (0..1), normalized } or null when nothing overlaps.
 * Confidence >= 0.6 is a solid match; below 0.4 the match is a guess.
 */
export function matchTitle(rawTitle) {
  const normalized = normalizeTitle(rawTitle);
  if (memo.has(normalized)) return memo.get(normalized);
  const result = compute(normalized);
  if (memo.size > 20000) memo.clear();
  memo.set(normalized, result);
  return result;
}

function compute(normalized) {
  if (!normalized) return null;
  const hits = exact.get(normalized);
  if (hits) {
    // The same title can belong to several occupations ("Data Analyst" is listed under 8).
    // Prefer the occupation whose official name shares the most words with it, then the stronger title source.
    const q = new Set(tokens(normalized));
    const overlap = (code) => tokens(OCCUPATIONS[code].t).filter(t => q.has(t)).length;
    const main = (code) => (code.endsWith(".00") ? 1 : 0);
    const hit = hits.slice().sort((a, b) => (overlap(b.code) - overlap(a.code)) || (b.w - a.w) || (main(b.code) - main(a.code)))[0];
    const confidence = hits.length > 1 && overlap(hit.code) === 0 ? 0.85 : 1;
    return { code: hit.code, title: OCCUPATIONS[hit.code].t, confidence, normalized };
  }

  const qToks = [...new Set(tokens(normalized))];
  if (!qToks.length) return null;
  const qIdf = qToks.reduce((s, t) => s + idf(t), 0);

  // Accumulate matched idf per candidate entry.
  const matched = new Map();
  for (const t of qToks) {
    const list = postings.get(t);
    if (!list || list.length > 8000) continue; // skip near-universal tokens
    const v = idf(t);
    for (const i of list) matched.set(i, (matched.get(i) || 0) + v);
  }

  let best = null;
  for (const [i, m] of matched) {
    const e = entries[i];
    const coverQ = m / qIdf;          // how much of the listing title is explained
    const coverE = m / e.idfSum;      // how much of the O*NET title is used
    const score = (0.7 * coverQ + 0.3 * coverE) * (1 + 0.04 * e.w);
    if (!best || score > best.score) best = { score, code: e.code };
  }
  if (!best) return null;
  const confidence = Math.min(0.99, best.score / 1.12);
  return { code: best.code, title: OCCUPATIONS[best.code].t, confidence: Math.round(confidence * 100) / 100, normalized };
}

export function getOccupation(code) {
  const o = OCCUPATIONS[code];
  if (!o) return null;
  return {
    code, title: o.t, description: o.d, jobZone: o.z, tasks: o.tasks, skills: o.skills,
    field: fieldFor(code),
    onetUrl: `https://www.onetonline.org/link/summary/${code}`,
  };
}
