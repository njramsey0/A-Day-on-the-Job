// Aggregates every job source into one normalized list.
// Each source is fetched on its own schedule (ttlHours), saved to disk, and searched locally,
// so the job APIs are called a few times a day, not on every search.
import { config } from "../config.js";
import { cacheGet, cacheSet, once } from "../lib/cache.js";
import { excerpt } from "../lib/text.js";
import { matchTitle, fieldFor } from "../occupations.js";
import arbeitnow from "./arbeitnow.js";
import remotive from "./remotive.js";
import jobicy from "./jobicy.js";
import himalayas from "./himalayas.js";
import themuse from "./themuse.js";
import adzuna from "./adzuna.js";

// Only http(s) links from job boards are kept, so a listing can never inject a javascript: URL.
const safeUrl = (u) => /^https?:\/\//i.test(String(u || "").trim());
const keep = (r) => r.title && safeUrl(r.url);

const ALL = [arbeitnow, remotive, jobicy, himalayas, themuse, adzuna];
const RETRY_AFTER_FAIL_MIN = 20;

/**
 * Normalized listing format, shared by every source:
 * { id, source, sourceName, sourceUrl, title, company, location, remote, type, url, postedAt,
 *   salary: {min,max,currency,period,text}|null, salaryText, excerpt, tags,
 *   occupation: { code, title, confidence }|null, field }
 */
function normalize(src, raw) {
  const match = matchTitle(raw.title);
  return {
    id: `${src.id}:${raw.sourceId}`,
    source: src.id, sourceName: src.name, sourceUrl: src.home,
    title: (raw.title || "").trim(), company: (raw.company || "").trim(), location: (raw.location || "").trim(),
    remote: !!raw.remote, type: raw.type || "", url: raw.url, postedAt: raw.postedAt,
    salary: raw.salary, salaryText: salaryText(raw.salary),
    excerpt: excerpt(raw.text || ""), tags: (raw.tags || []).slice(0, 8),
    occupation: match ? { code: match.code, title: match.title, confidence: match.confidence } : null,
    field: match && match.confidence >= 0.4 ? fieldFor(match.code) : "Other",
  };
}

const SYMBOL = { USD: "$", EUR: "€", GBP: "£", CAD: "CA$", AUD: "A$" };
export function money(n, currency = "USD") {
  const sym = SYMBOL[currency] ?? (currency ? currency + " " : "$");
  return n >= 1000 ? `${sym}${Math.round(n / 1000)}k` : `${sym}${Math.round(n)}`;
}
function salaryText(s) {
  if (!s) return "";
  if (s.text) return s.text;
  const per = { yearly: "", annual: "", monthly: "/mo", hourly: "/hr", weekly: "/wk" }[String(s.period || "").toLowerCase()] ?? "";
  const cur = s.currency || "USD";
  if (s.min && s.max && s.min !== s.max) return `${money(s.min, cur)} to ${money(s.max, cur)}${per}`;
  return `${money(s.min || s.max, cur)}${per}`;
}

// In-memory state per source: { jobs, fetchedAt, error, failedAt }
const state = new Map();

function sourcesEnabled() {
  return ALL.filter(s => !config.disabledSources.has(s.id) && (s.enabled ? s.enabled() : true));
}

async function refresh(src) {
  return once(`source:${src.id}`, async () => {
    const st = state.get(src.id) || {};
    try {
      const raw = await src.fetchAll();
      const jobs = raw.filter(keep).map(r => normalize(src, r));
      const next = { jobs, fetchedAt: Date.now(), error: null, failedAt: null };
      state.set(src.id, next);
      cacheSet("listings", src.id, { fetchedAt: next.fetchedAt, raw });
      console.log(`[jobs] ${src.name}: ${jobs.length} listings`);
    } catch (e) {
      // Keep serving the last good copy; just remember the failure.
      state.set(src.id, { ...st, jobs: st.jobs || [], error: e.message, failedAt: Date.now() });
      console.warn(`[jobs] ${src.name} failed: ${e.message}`);
    }
  });
}

// On startup, restore the last saved copy of every source so a restart costs no API calls.
export function loadSaved() {
  for (const src of sourcesEnabled()) {
    const saved = cacheGet("listings", src.id);
    if (saved?.raw) {
      state.set(src.id, { jobs: saved.raw.filter(keep).map(r => normalize(src, r)), fetchedAt: saved.fetchedAt, error: null });
    }
  }
}

function isStale(src) {
  const st = state.get(src.id);
  if (!st || !st.fetchedAt) {
    return !st?.failedAt || Date.now() - st.failedAt > RETRY_AFTER_FAIL_MIN * 60e3;
  }
  if (st.failedAt && Date.now() - st.failedAt < RETRY_AFTER_FAIL_MIN * 60e3) return false;
  return Date.now() - st.fetchedAt > src.ttlHours * 3600e3;
}

/** Makes sure every source has data. Sources with nothing yet are awaited; stale ones refresh in the background. */
export async function ensureFresh() {
  const waits = [];
  for (const src of sourcesEnabled()) {
    if (!isStale(src)) continue;
    const p = refresh(src);
    if (!state.get(src.id)?.jobs?.length) waits.push(p);
  }
  await Promise.all(waits);
}

export function sourceStatus() {
  return sourcesEnabled().map(src => {
    const st = state.get(src.id) || {};
    return {
      id: src.id, name: src.name, url: src.home,
      ok: !!st.jobs?.length, count: st.jobs?.length || 0,
      fetchedAt: st.fetchedAt ? new Date(st.fetchedAt).toISOString() : null,
      error: st.error || null,
    };
  });
}

function allJobs() {
  const seen = new Set();
  const out = [];
  for (const src of sourcesEnabled()) {
    for (const j of state.get(src.id)?.jobs || []) {
      // The same job is often posted on several boards; keep the first copy.
      const key = `${j.title}|${j.company}`.toLowerCase().replace(/[^a-z0-9|]+/g, "");
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(j);
    }
  }
  return out.sort((a, b) => (b.postedAt || "").localeCompare(a.postedAt || ""));
}

export function getJob(id) {
  const src = String(id).split(":")[0];
  return (state.get(src)?.jobs || []).find(j => j.id === id) || null;
}

export function searchJobs({ q = "", field = "All", offset = 0, limit = 40 }) {
  const terms = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  const matchesQuery = (j) => {
    if (!terms.length) return true;
    const hay = `${j.title} ${j.company} ${j.location} ${j.occupation?.title || ""} ${j.field} ${j.tags.join(" ")}`.toLowerCase();
    return terms.every(t => hay.includes(t));
  };
  const byQuery = allJobs().filter(matchesQuery);
  // Field chips are computed from the query results, before the field filter is applied.
  const counts = new Map();
  for (const j of byQuery) counts.set(j.field, (counts.get(j.field) || 0) + 1);
  const fields = [...counts].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
  const filtered = field && field !== "All" ? byQuery.filter(j => j.field === field) : byQuery;
  return { total: filtered.length, fields, jobs: filtered.slice(offset, offset + limit) };
}
