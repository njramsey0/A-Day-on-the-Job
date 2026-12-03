// Client-side career search over official titles and ~50k alternate titles ("RN", "line cook", "web developer").
// Every word typed must match the start of a word in the title. Official titles rank above alternate titles.
const words = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9+#]+/).filter(Boolean);

let entries = []; // { w: words, text, idx, alt, base }

export function index(careers, titles = []) {
  // base: broad occupations (codes ending in .00) win ties over their specialties (e.g. "RN")
  const base = (i) => careers[i].id.endsWith("-00");
  entries = careers.map((c, i) => ({ w: words(c.t), text: c.t.toLowerCase(), idx: i, alt: null, base: base(i) }));
  for (const [t, i, reported] of titles) entries.push({ w: words(t), text: t.toLowerCase(), idx: i, alt: t, base: base(i), reported: !!reported });
  // Popularity proxy: careers that go by many names (Registered Nurses, Cashiers) are broad, common jobs
  names = new Map();
  for (const [, i] of titles) names.set(i, (names.get(i) || 0) + 1);
}
let names = new Map();

/** Returns Map(careerIndex -> { score, alt }) for careers matching the query, or null for an empty query. */
export function search(query) {
  const q = words(query);
  if (!q.length) return null;
  const full = query.trim().toLowerCase();
  const best = new Map();
  for (const e of entries) {
    let score = e.alt ? 50 : 100;
    let ok = true;
    for (const t of q) {
      const hit = e.w.find((w) => w.startsWith(t));
      if (!hit) { ok = false; break; }
      if (hit === t || hit === t + "s" || hit === t + "es") score += 8; // whole word (or its plural)
      else score -= 10; // only the start of a longer word ("mechanic" in "mechanical")
    }
    if (!ok) continue;
    if (e.text === full) score += 40; // an exact title, even an everyday one ("Nurse")
    else if (e.text.startsWith(full)) score += 10;
    score -= e.w.length * 2; // shorter, closer titles first
    if (e.base) score += 3;
    if (e.reported) score += 6; // titles workers report beat long lists of alternate names
    const prev = best.get(e.idx);
    if (!prev || prev.score < score) best.set(e.idx, { score, alt: e.alt, official: prev?.official || !e.alt });
    else if (!e.alt) prev.official = true;
  }
  // Careers whose official title also matches rank above ones matched only by another name
  for (const [i, v] of best) {
    if (v.official && v.alt) { v.score += 15; v.alt = null; }
    v.score += 3 * Math.log2(1 + (names.get(i) || 0));
  }
  return best;
}
