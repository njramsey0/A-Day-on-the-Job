// Adzuna: free developer key required (https://developer.adzuna.com). Enabled only when ADZUNA_APP_ID and ADZUNA_APP_KEY are set.
import { fetchJson } from "../lib/http.js";
import { config } from "../config.js";

export default {
  id: "adzuna", name: "Adzuna", home: "https://www.adzuna.com", ttlHours: 3,
  enabled: () => !!(config.adzunaAppId && config.adzunaAppKey),
  async fetchAll() {
    const out = [];
    for (let page = 1; page <= 4; page++) {
      const q = new URLSearchParams({ app_id: config.adzunaAppId, app_key: config.adzunaAppKey, results_per_page: "50", "content-type": "application/json" });
      const j = await fetchJson(`https://api.adzuna.com/v1/api/jobs/${config.adzunaCountry}/search/${page}?${q}`);
      for (const x of j.results || []) {
        out.push({
          sourceId: String(x.id), title: x.title, company: x.company?.display_name || "",
          location: x.location?.display_name || "", remote: /remote/i.test(x.title + " " + (x.description || "")),
          type: [x.contract_time, x.contract_type].filter(Boolean).join(", ").replace(/_/g, " "), url: x.redirect_url,
          postedAt: x.created || null,
          salary: x.salary_min || x.salary_max ? { min: x.salary_min, max: x.salary_max, currency: config.adzunaCountry === "gb" ? "GBP" : "USD", period: "yearly", estimated: x.salary_is_predicted === "1" } : null,
          tags: x.category?.label ? [x.category.label] : [], text: x.description || "",
        });
      }
      if ((j.results || []).length < 50) break;
    }
    return out;
  },
};
