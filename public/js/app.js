// Page logic: search and results, then the job detail view (player, tasks, skills, certifications).
import * as api from "./api.js";
import * as player from "./player.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const PAGE = 40;

const state = { q: "", field: "All", offset: 0, jobs: [], total: 0, fields: [], controller: null };

// ---------- Home: search and results ----------

function buildChips() {
  const names = ["All", ...state.fields.slice(0, 10).map((f) => f.name)];
  if (state.field !== "All" && !names.includes(state.field)) names.push(state.field);
  $("chips").innerHTML = names.map((f) => `<button class="chip" aria-pressed="${f === state.field}" data-f="${esc(f)}">${esc(f)}</button>`).join("");
}

function jobRow(j) {
  const where = [j.company, j.location].filter(Boolean).join(" • ");
  const pay = j.salaryText || "";
  return `<li><button class="job" data-id="${esc(j.id)}"><h3>${esc(j.title)}</h3><span class="pay">${esc(pay)}</span><p>${esc(where)}${where ? " • " : ""}via ${esc(j.sourceName)}</p></button></li>`;
}

function renderList() {
  $("count").textContent = state.total + (state.total === 1 ? " job" : " jobs");
  $("list").innerHTML = state.jobs.length
    ? state.jobs.map(jobRow).join("")
    : '<li class="empty">No jobs match that search. Try a shorter title or clear the field filter.</li>';
  $("more").hidden = state.jobs.length >= state.total;
}

function renderSources(sources, snapshotDate) {
  const ok = sources.filter((s) => s.ok);
  const down = sources.filter((s) => !s.ok);
  const link = (s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a>`;
  let html = ok.length ? `${api.isSnapshot ? "Listings" : "Live listings"} from ${ok.map(link).join(", ")}.` : "";
  if (api.isSnapshot && snapshotDate) html += ` Snapshot taken ${new Date(snapshotDate).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}; some jobs may be filled.`;
  else if (down.length) html += ` ${down.map((s) => esc(s.name)).join(", ")} ${down.length === 1 ? "is" : "are"} unavailable right now.`;
  $("sources").innerHTML = html.trim();
}

async function search({ append = false } = {}) {
  state.controller?.abort();
  const controller = (state.controller = new AbortController());
  if (!append) state.offset = 0;
  try {
    const data = await api.searchJobs({ q: state.q, field: state.field, offset: state.offset, limit: PAGE }, controller.signal);
    state.jobs = append ? state.jobs.concat(data.jobs) : data.jobs;
    state.total = data.total;
    state.fields = data.fields;
    buildChips();
    renderList();
    renderSources(data.sources, data.snapshotDate);
  } catch (e) {
    if (e.name === "AbortError") return;
    $("count").textContent = "We couldn't load job listings right now.";
    $("list").innerHTML = `<li class="empty">${esc(e.message)} Check your connection and try again in a moment.</li>`;
  }
}

let debounce;
$("q").addEventListener("input", (e) => {
  state.q = e.target.value;
  clearTimeout(debounce);
  debounce = setTimeout(() => search(), 250);
});
$("chips").addEventListener("click", (e) => {
  const b = e.target.closest(".chip");
  if (!b) return;
  state.field = b.dataset.f;
  buildChips();
  search();
});
$("list").addEventListener("click", (e) => {
  const b = e.target.closest(".job");
  if (b) location.hash = api.jobHash(b.dataset.id);
});
$("more").addEventListener("click", () => {
  state.offset += PAGE;
  search({ append: true });
});

// ---------- Detail view ----------

let openId = null;

async function openJob(id) {
  openId = id;
  $("home").hidden = true;
  $("detail").hidden = false;
  window.scrollTo(0, 0);

  let job = state.jobs.find((j) => j.id === id);
  if (!job) {
    $("title").textContent = "Loading…";
    try {
      job = (await api.getJob(id)).job;
    } catch (e) {
      if (openId !== id) return;
      $("title").textContent = "Listing not found";
      $("meta").textContent = "";
      $("listing").textContent = `${e.message} It may have been filled or removed.`;
      $("apply").parentElement.hidden = true;
      player.loading("");
      clearSections();
      return;
    }
  }
  if (openId !== id) return;

  $("title").textContent = job.title;
  $("meta").textContent = job.field && job.field !== "Other" ? job.field : "";
  $("listing").textContent = [job.company, job.location, job.type, job.salaryText && `Posted pay ${job.salaryText}`].filter(Boolean).join(" • ");
  $("apply").href = /^https?:\/\//i.test(job.url) ? job.url : job.sourceUrl;
  $("apply").textContent = `View and apply on ${job.sourceName}`;
  $("apply").parentElement.hidden = false;
  clearSections();
  player.loading("Building a preview of the day…");

  let p;
  try {
    p = await api.getProfile(id);
  } catch (e) {
    if (openId !== id) return;
    player.loading("We couldn't load the preview for this job.");
    $("tasksIntro").textContent = e.message;
    return;
  }
  if (openId !== id) return;
  renderProfile(job, p);
}

function clearSections() {
  for (const id of ["tasks", "skills", "certs"]) $(id).innerHTML = "";
  $("tasksIntro").textContent = "";
  $("credit").textContent = "";
  $("playerNote").textContent = "A scripted preview of a typical day in this occupation.";
}

function renderProfile(job, p) {
  if (!p.occupation) {
    player.loading("We couldn't match this title to a known occupation.");
    $("tasksIntro").textContent = "Read the full listing for the duties of this role.";
    return;
  }
  const o = p.occupation;
  const meta = [o.field];
  if (p.pay) meta.push(`Typical pay ${p.pay.text}`);
  $("meta").textContent = meta.join(" • ");

  player.load(p.day);
  const closest = o.confidence < 0.6;
  $("playerNote").textContent = closest
    ? `A scripted preview based on the closest matching occupation, ${o.title}. The actual job may differ.`
    : `A scripted preview of a typical day for ${o.title.toLowerCase()}.`;

  $("tasksIntro").textContent = `What ${o.title.toLowerCase()} spend the most time on.`;
  $("tasks").innerHTML = p.tasks.map(([b, s]) => `<li><b>${esc(b)}</b><span>${esc(s)}</span></li>`).join("");
  $("skills").innerHTML = p.skills.map((s) => `<li>${esc(s)}</li>`).join("");
  $("certs").innerHTML = p.certs.length
    ? p.certs.map((c) => `<li><div><b>${esc(c.name)}</b><small>${esc(c.provider)} • ${esc(c.why)}</small></div><a class="go" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">Take the course</a></li>`).join("")
    : `<li><div><b>No specific certification is common for this role</b><small>Check the listing for any licenses the employer requires.</small></div></li>`;

  const pay = p.pay ? ` Pay: BLS Occupational Employment and Wage Statistics, ${esc(p.pay.note.toLowerCase())}.` : "";
  $("credit").innerHTML =
    `Occupation data: <a href="${esc(o.onetUrl)}" target="_blank" rel="noopener noreferrer">O*NET ${esc(o.code)} ${esc(o.title)}</a> (U.S. Department of Labor, CC BY 4.0).${pay} ` +
    `Listing via <a href="${esc(job.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(job.sourceName)}</a>.`;
}

function close() {
  openId = null;
  player.stop();
  $("detail").hidden = true;
  $("home").hidden = false;
}

$("back").addEventListener("click", () => {
  if (history.length > 1 && api.idFromHash(location.hash)) history.back();
  else location.hash = "";
});

// ---------- Routing (#/job/<id> so a job page can be bookmarked or refreshed) ----------

function route() {
  const id = api.idFromHash(location.hash);
  if (id) openJob(id);
  else { close(); window.scrollTo(0, 0); }
}
window.addEventListener("hashchange", route);

search();
route();
