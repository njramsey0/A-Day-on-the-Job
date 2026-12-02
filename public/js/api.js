// Data layer. Two modes:
//   live (default)  calls the Node server's JSON API
//   snapshot        reads JSON files built by `npm run snapshot` (for hosts that only serve static files)
const SNAPSHOT = document.querySelector('meta[name="job-day-mode"]')?.content === "snapshot";

async function get(path, signal) {
  const res = await fetch(path, { signal, headers: { Accept: "application/json" } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// ---------- snapshot mode ----------
let snap = null;
function loadSnapshot() {
  snap ||= Promise.all([get("data/meta.json"), get("data/jobs.json"), get("data/occupations.json")])
    .then(([meta, jobs, occ]) => ({ meta, jobs, occ, byId: new Map(jobs.map((j) => [j.id, j])) }));
  return snap;
}

function searchLocal(jobs, { q = "", field = "All", offset = 0, limit = 40 }) {
  const terms = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  const byQuery = jobs.filter((j) => {
    if (!terms.length) return true;
    const hay = `${j.title} ${j.company} ${j.location} ${j.occupation?.title || ""} ${j.field}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
  const counts = new Map();
  for (const j of byQuery) counts.set(j.field, (counts.get(j.field) || 0) + 1);
  const fields = [...counts].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
  const filtered = field && field !== "All" ? byQuery.filter((j) => j.field === field) : byQuery;
  return { total: filtered.length, fields, jobs: filtered.slice(offset, offset + limit) };
}

// ---------- public API (same shapes in both modes) ----------
export const isSnapshot = SNAPSHOT;

export async function searchJobs(params, signal) {
  if (!SNAPSHOT) return get(`/api/jobs?${new URLSearchParams(params)}`, signal);
  const s = await loadSnapshot();
  return { ...searchLocal(s.jobs, params), sources: s.meta.sources, snapshotDate: s.meta.builtAt };
}

export async function getJob(id) {
  if (!SNAPSHOT) return get(`/api/jobs/${encodeURIComponent(id)}`);
  const job = (await loadSnapshot()).byId.get(id);
  if (!job) throw new Error("This listing is no longer available.");
  return { job };
}

export async function getProfile(id) {
  if (!SNAPSHOT) return get(`/api/jobs/${encodeURIComponent(id)}/profile`);
  const s = await loadSnapshot();
  const job = s.byId.get(id);
  const o = job?.occupation && s.occ[job.occupation.code];
  if (!o) return { occupation: null };
  return {
    occupation: { code: job.occupation.code, title: o.title, description: o.description, field: o.field, confidence: job.occupation.confidence, onetUrl: o.onetUrl },
    pay: o.pay, tasks: o.tasks, skills: o.skills, day: o.day, certs: o.certs, generator: o.generator,
  };
}

// Job page addresses. Snapshot hosts (claude.ai) only keep plain #name hashes, so jobs use #job-<number> there.
export function jobHash(id) {
  return SNAPSHOT ? `#job-${id.split(":").pop()}` : `#/job/${encodeURIComponent(id)}`;
}
export function idFromHash(hash) {
  const live = hash.match(/^#\/job\/(.+)$/);
  if (live) return decodeURIComponent(live[1]);
  const snapM = SNAPSHOT && hash.match(/^#job-(\d+)$/);
  return snapM ? `s:${snapM[1]}` : null;
}
