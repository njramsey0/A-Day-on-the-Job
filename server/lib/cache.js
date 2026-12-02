// Small JSON-on-disk cache. Each namespace is a folder; each key is a file. Survives restarts.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { config } from "../config.js";

function fileFor(ns, key) {
  const safe = String(key).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "x";
  const hash = crypto.createHash("sha1").update(String(key)).digest("hex").slice(0, 8);
  return path.join(config.cacheDir, ns, `${safe}-${hash}.json`);
}

export function cacheGet(ns, key) {
  try { return JSON.parse(fs.readFileSync(fileFor(ns, key), "utf8")); } catch { return null; }
}

export function cacheSet(ns, key, value) {
  const f = fileFor(ns, key);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(value));
  fs.renameSync(tmp, f); // atomic replace, so a crash never leaves half a file
  return value;
}

export function cacheList(ns) {
  const dir = path.join(config.cacheDir, ns);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith(".json")).map(f => {
    try { return JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); } catch { return null; }
  }).filter(Boolean);
}

// Runs fn once per key at a time; concurrent callers share the same promise.
const inflight = new Map();
export function once(key, fn) {
  if (inflight.has(key)) return inflight.get(key);
  const p = Promise.resolve().then(fn).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}
