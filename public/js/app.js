// Page logic: career search and filters, then the career page (player, tasks, skills, getting started, certifications).
import * as api from "./api.js";
import * as player from "./player.js";
import * as finder from "./search.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const safeUrl = (u) => (/^https?:\/\//i.test(u) ? u : "#");
const PAGE = 40;

// O*NET interest areas (RIASEC), in everyday words
const INTERESTS = { R: "Hands-on work", I: "Solving problems", A: "Creating things", S: "Helping people", E: "Leading and persuading", C: "Organizing details" };

const state = { q: "", interest: null, prep: null, field: null, shown: PAGE, data: null, results: [] };

// ---------- Home: search, filters and results ----------

function chipRow(el, options, current, key) {
  el.innerHTML = [["", "Any"], ...options].map(([v, label]) =>
    `<button class="chip" aria-pressed="${(current ?? "") === v}" data-k="${key}" data-v="${esc(v)}">${esc(label)}</button>`).join("");
}
function buildChips() {
  const { meta } = state.data;
  chipRow($("interests"), Object.entries(INTERESTS), state.interest, "interest");
  chipRow($("preps"), Object.entries(meta.prep).map(([z, p]) => [z, p.level]), state.prep, "prep");
  if ($("field").options.length === 1) $("field").insertAdjacentHTML("beforeend", meta.fields.map((f) => `<option>${esc(f)}</option>`).join(""));
  $("field").value = state.field || "";
}

function careerRow(c, alt) {
  const sub = alt ? `Also called ${esc(alt)}. ${esc(c.b)}` : esc(c.b);
  return `<li><button class="job" data-id="${esc(c.id)}"><h3>${esc(c.t)}</h3><span class="pay">${esc(c.p || "")}</span><p>${sub}</p></button></li>`;
}

function filter() {
  const { careers } = state.data;
  const hits = finder.search(state.q);
  let list = hits
    ? [...hits].sort((a, b) => b[1].score - a[1].score || careers[a[0]].t.localeCompare(careers[b[0]].t)).map(([i, h]) => ({ c: careers[i], alt: h.alt }))
    : careers.map((c) => ({ c, alt: null }));
  list = list.filter(({ c }) =>
    (!state.interest || c.i.includes(state.interest)) &&
    (!state.prep || String(c.z) === state.prep) &&
    (!state.field || c.f === state.field));
  state.results = list;
  state.shown = PAGE;
  render();
}

function render() {
  const n = state.results.length;
  const filtered = state.q || state.interest || state.prep || state.field;
  $("count").textContent = `${n} ${n === 1 ? "career" : "careers"}${filtered ? "" : " to explore"}`;
  $("list").innerHTML = n
    ? state.results.slice(0, state.shown).map(({ c, alt }) => careerRow(c, alt)).join("")
    : '<li class="empty">No careers match. Try a different word, or set a filter back to Any.</li>';
  $("more").hidden = state.shown >= n;
}

let debounce;
$("q").addEventListener("input", (e) => {
  state.q = e.target.value;
  clearTimeout(debounce);
  debounce = setTimeout(() => state.data && filter(), 200);
});
$("home").addEventListener("click", (e) => {
  const chip = e.target.closest(".chip[data-k]");
  if (chip) {
    state[chip.dataset.k] = chip.dataset.v || null;
    buildChips();
    filter();
  }
});
for (const id of ["list", "related"]) {
  $(id).addEventListener("click", (e) => {
    const b = e.target.closest(".job");
    if (b) location.hash = api.careerHash(b.dataset.id);
  });
}
$("field").addEventListener("change", (e) => { state.field = e.target.value || null; filter(); });
$("more").addEventListener("click", () => { state.shown += PAGE; render(); });

// ---------- Career page ----------

let openId = null;
let homeScroll = 0;

async function openCareer(id) {
  if (!$("detail").hidden && openId === id) return;
  if ($("detail").hidden) homeScroll = window.scrollY;
  openId = id;
  $("home").hidden = true;
  $("detail").hidden = false;
  window.scrollTo(0, 0);
  clearSections();

  const { byId, meta } = state.data;
  const c = byId.get(id);
  if (!c) {
    $("title").textContent = "Career not found";
    $("about").textContent = "This link doesn't match a career in our list. Go back to search for another one.";
    player.loading("");
    return;
  }
  $("title").textContent = c.t;
  $("meta").textContent = metaLine(c, meta);
  document.title = `${c.t} | A Day On The Job`;
  player.loading("Loading a typical day…");

  let d;
  try {
    d = await api.getDetail(id);
  } catch (e) {
    if (openId !== id) return;
    player.loading("We couldn't load this career right now.");
    $("about").textContent = `${e.message} Check your connection and try again.`;
    return;
  }
  if (openId !== id) return;
  renderCareer(c, d, meta);
}

function metaLine(c, meta) {
  return [c.f, meta.prep[c.z]?.level, c.p && `Typical pay ${c.p}`].filter(Boolean).join(" • ");
}

function clearSections() {
  for (const id of ["about", "also", "tasksIntro", "startIntro", "credit", "playerNote"]) $(id).textContent = "";
  for (const id of ["tasks", "skills", "start", "certs", "related"]) $(id).innerHTML = "";
}

function renderCareer(c, d, meta) {
  const lower = c.t.toLowerCase();
  $("about").textContent = d.d;
  const likes = c.i.map((k) => INTERESTS[k].toLowerCase()).join(" and ");
  $("also").textContent = [
    d.also.length ? `Also called ${d.also.slice(0, 4).join(", ")}.` : "",
    likes ? `A good fit if you enjoy ${likes}.` : "",
  ].filter(Boolean).join(" ");

  if (d.day.length) {
    player.load(d.day);
    $("playerNote").textContent = `A scripted preview of a typical day for ${lower}. Real days vary by employer and setting.`;
  } else player.loading("No preview is available for this career yet.");

  $("tasksIntro").textContent = `What ${lower} spend the most time on.`;
  $("tasks").innerHTML = d.tasks.map(([b, s]) => `<li><b>${esc(b)}</b><span>${esc(s)}</span></li>`).join("");
  $("skills").innerHTML = d.skills.map((s) => `<li>${esc(s)}</li>`).join("");
  $("skills").parentElement.hidden = !d.skills.length; // O*NET lists none for a few careers

  // How to get started: preparation level, what education workers have, training and experience
  const prep = meta.prep[c.z];
  $("startIntro").textContent = prep ? `${prep.level} is typical for this career.` : "";
  const rows = [];
  if (d.edu.length) rows.push(["Education workers have", d.edu.map(([level, pct]) => `${level} (${pct}%)`).join(", ")]);
  if (prep) {
    rows.push(["Education usually needed", prep.education]);
    rows.push(["Training", prep.training]);
    rows.push(["Experience", prep.experience]);
  }
  $("start").innerHTML = rows.map(([b, s]) => `<li><b>${esc(b)}</b><span>${esc(s)}</span></li>`).join("");

  $("certs").innerHTML = d.certs.length
    ? d.certs.map((x) => `<li><div><b>${esc(x.name)}</b><small>${esc(x.provider)} • ${esc(x.why)}</small></div><a class="go" href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener noreferrer">Take the course</a></li>`).join("")
    : `<li><div><b>No single certification is standard for this career</b><small>Most people get started through the education and training above.</small></div></li>`;

  const related = d.rel.map((r) => state.data.byId.get(r)).filter(Boolean);
  $("related").innerHTML = related.map((r) => careerRow(r)).join("");
  $("related").parentElement.hidden = !related.length;

  const code = api.onetCode(c.id);
  const pay = d.pay ? ` Pay: U.S. Bureau of Labor Statistics, national 25th to 75th percentile${d.pay.year ? `, ${d.pay.year}` : ""}.` : "";
  $("credit").innerHTML =
    `Career data: <a href="https://www.onetonline.org/link/summary/${esc(code)}" target="_blank" rel="noopener noreferrer">O*NET ${esc(code)} ${esc(c.t)}</a> ` +
    `(O*NET ${esc(meta.onetVersion)}, U.S. Department of Labor, CC BY 4.0).${pay}`;
}

function close() {
  openId = null;
  player.stop();
  document.title = "A Day On The Job";
  $("detail").hidden = true;
  $("home").hidden = false;
  window.scrollTo(0, homeScroll);
}

$("back").addEventListener("click", () => {
  if (history.length > 1 && cameFromHome) history.back();
  else location.hash = "";
});

// ---------- Routing (#career-29-1141-00, so a career page can be bookmarked or refreshed) ----------

let cameFromHome = false;
function route() {
  const id = api.idFromHash(location.hash);
  if (id) openCareer(id);
  else { cameFromHome = true; close(); }
}
window.addEventListener("hashchange", route);

try {
  state.data = await api.loadCareers();
  finder.index(state.data.careers);
  buildChips();
  filter();
  route();
  // Alternate titles ("RN", "line cook") make search smarter; they load after the first paint.
  api.loadTitles().then((t) => { finder.index(state.data.careers, t); if (state.q) filter(); });
} catch (e) {
  $("count").textContent = "We couldn't load the careers right now.";
  $("list").innerHTML = `<li class="empty">${esc(e.message)} Check your connection and try again in a moment.</li>`;
}
