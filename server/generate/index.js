// Generates (once per job title) the day-in-the-life scenes and certification picks, and caches them on disk.
import { config } from "../config.js";
import { cacheGet, cacheSet, once } from "../lib/cache.js";
import { getCert, linkStatus } from "../certs.js";
import { generateWithTemplates } from "./templates.js";
import { generateWithClaude } from "./claude.js";

const claudeEnabled = () => !!config.anthropicKey;
const failedAt = new Map(); // key -> time of last Claude failure (avoid retrying on every page view)
const RETRY_MS = 3600e3;

/**
 * Returns { day, certs, generator, cached } for a job title matched to an occupation.
 * Cache key is the normalized title, so "Senior Registered Nurse (Nights)" and "Registered Nurse" share one entry.
 * A template result is upgraded once to a Claude result if a key is added later.
 */
export async function getDayAndCerts(normalizedTitle, occ, jobTitle) {
  const key = `${normalizedTitle || occ.title}|${occ.code}`;
  const cached = cacheGet("generated", key);
  const recentlyFailed = Date.now() - (failedAt.get(key) || 0) < RETRY_MS;
  const wantUpgrade = cached && cached.generator === "template" && claudeEnabled() && !recentlyFailed;
  if (cached && !wantUpgrade) return hydrate(cached, true);

  return once(`gen:${key}`, async () => {
    let result;
    if (claudeEnabled() && !recentlyFailed) {
      try {
        result = await generateWithClaude(occ, jobTitle);
      } catch (e) {
        failedAt.set(key, Date.now());
        console.warn(`[generate] Claude failed for "${jobTitle}", using templates: ${e.message}`);
      }
    }
    if (!result) {
      if (cached) return hydrate(cached, true); // keep the existing template entry; try Claude again next time
      result = generateWithTemplates(occ);
    }
    const entry = { key, title: normalizedTitle, code: occ.code, createdAt: new Date().toISOString(), ...result };
    cacheSet("generated", key, entry);
    return hydrate(entry, false);
  });
}

// Attach current catalog details (name, provider, url) so catalog fixes apply to cached entries too.
function hydrate(entry, cached) {
  const certs = (entry.certs || []).map(c => {
    const cert = getCert(c.id);
    return cert && { name: cert.name, provider: cert.provider, url: cert.url, why: c.why || cert.note, linkStatus: linkStatus(cert.url) };
  }).filter(Boolean);
  return { day: entry.day, certs, generator: entry.generator, cached };
}
