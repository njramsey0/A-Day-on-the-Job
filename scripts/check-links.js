// Checks every certification link (the catalog plus any links saved in generated content) and
// writes data/link-report.json. The server hides links marked "broken".
// Exit code 1 if any link is broken, so this can gate a deploy:  npm run check-links
import fs from "node:fs";
import path from "node:path";
import { ROOT, config } from "../server/config.js";
import { cacheList } from "../server/lib/cache.js";

const CHECKER_UA = "job-day-link-checker/1.0 (+certification link check)";
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "data/certs.json"), "utf8")).certs;

const urls = new Map(); // url -> [labels]
const add = (url, label) => { if (!urls.has(url)) urls.set(url, []); urls.get(url).push(label); };
for (const c of catalog) add(c.url, `${c.name} (${c.provider})`);
for (const g of cacheList("generated")) for (const c of g.certs || []) if (c.url) add(c.url, `${c.name} (generated)`);

async function check(url) {
  const attempt = async (method) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 20000);
    try {
      const res = await fetch(url, { method, redirect: "follow", signal: ctrl.signal, headers: { "User-Agent": CHECKER_UA, Accept: "text/html,*/*" } });
      res.body?.cancel?.();
      return { status: res.status, finalUrl: res.url };
    } finally { clearTimeout(t); }
  };
  try {
    let r = await attempt("HEAD");
    if (r.status === 405 || r.status === 403 || r.status === 404 || r.status >= 500) r = await attempt("GET"); // some sites mishandle HEAD
    const redirected = r.finalUrl && r.finalUrl.replace(/\/$/, "") !== url.replace(/\/$/, "");
    let status;
    const final = String(r.finalUrl || "").toLowerCase();
    if (r.status >= 200 && r.status < 300 && /(^|[\/_-])(404|not-?found|page-?not-?found|error)([\/_.-]|$)/.test(final.replace(/^https?:\/\/[^/]+/, ""))) status = "broken"; // "soft 404"
    else if (r.status >= 200 && r.status < 300 && /apology|captcha|challenge|access-?denied|blocked/.test(final)) status = "blocked";
    else if (r.status >= 200 && r.status < 300) status = redirected ? "redirected" : "ok";
    else if ([401, 403, 429, 999].includes(r.status)) status = "blocked"; // bot protection; works in a browser
    else status = "broken";
    return { status, http: r.status, finalUrl: r.finalUrl };
  } catch (e) {
    const msg = String(e.cause?.code || e.message);
    // Proxy refusals or DNS blocks in a sandbox are not proof the link is dead.
    if (/ENOTFOUND|EAI_AGAIN/.test(msg)) return { status: "broken", error: "Domain not found" };
    if (/abort/i.test(msg)) return { status: "broken", error: "Timed out" };
    return { status: "unreachable", error: msg };
  }
}

console.log(`Checking ${urls.size} certification links...\n`);
const results = {};
const list = [...urls.keys()];
for (let i = 0; i < list.length; i += 6) {
  await Promise.all(list.slice(i, i + 6).map(async (url) => { results[url] = { ...(await check(url)), usedBy: urls.get(url) }; }));
}

const icon = { ok: "OK        ", redirected: "REDIRECT  ", blocked: "BLOCKED   ", unreachable: "UNREACHED ", broken: "BROKEN    " };
for (const [url, r] of Object.entries(results).sort((a, b) => a[1].status.localeCompare(b[1].status))) {
  console.log(`${icon[r.status]}${r.http || ""}\t${url}${r.status === "redirected" ? `\n\t\t-> ${r.finalUrl}` : ""}${r.error ? `  (${r.error})` : ""}`);
}
const count = (s) => Object.values(results).filter(r => r.status === s).length;
const broken = Object.entries(results).filter(([, r]) => r.status === "broken");
console.log(`\n${count("ok")} ok, ${count("redirected")} redirected, ${count("blocked")} blocked by bot protection (check by hand), ${count("unreachable")} unreachable, ${broken.length} broken`);
if (broken.length) {
  console.log("\nBroken links (hidden on the site until fixed in data/certs.json):");
  for (const [url, r] of broken) console.log(`  ${url}\n    used by: ${r.usedBy.join(", ")}`);
}

fs.writeFileSync(path.join(ROOT, "data/link-report.json"), JSON.stringify({ checkedAt: new Date().toISOString(), results }, null, 2));
console.log(`\nWrote data/link-report.json`);
process.exit(broken.length ? 1 : 0);
