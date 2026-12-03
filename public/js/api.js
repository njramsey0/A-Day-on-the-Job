// Data layer. Everything is static JSON built by `npm run build`, so the site works on any static host.
async function get(path) {
  const res = await fetch(path, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Could not load ${path} (${res.status}).`);
  return res.json();
}

let base = null;
/** Career summaries and site metadata (small; loaded on first paint). */
export function loadCareers() {
  base ||= Promise.all([get("data/careers.json"), get("data/meta.json")]).then(([careers, meta]) => ({
    careers, meta, byId: new Map(careers.map((c, i) => [c.id, { ...c, idx: i }])),
  }));
  return base;
}

let titles = null;
/** Alternate job titles for search, [title, careerIndex]. Larger, so it loads in the background. */
export function loadTitles() {
  titles ||= get("data/titles.json").catch(() => { titles = null; return []; });
  return titles;
}

const groups = new Map();
/** Full page data for one career. Details are split by occupation group (the first two digits of the code). */
export async function getDetail(id) {
  const g = id.slice(0, 2);
  if (!groups.has(g)) groups.set(g, get(`data/details/${g}.json`).catch((e) => { groups.delete(g); throw e; }));
  const d = (await groups.get(g))[id];
  if (!d) throw new Error("We couldn't find that career.");
  return d;
}

// Career page addresses are plain hashes like #career-29-1141-00, which every host keeps on reload.
export const careerHash = (id) => `#career-${id}`;
export function idFromHash(hash) {
  const m = hash.match(/^#career-(\d\d-\d{4}-\d\d)$/);
  return m ? m[1] : null;
}
export const onetCode = (id) => id.replace(/-(\d\d)$/, ".$1");
