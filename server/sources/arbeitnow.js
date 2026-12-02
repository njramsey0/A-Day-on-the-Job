// Arbeitnow: free, no key. Mostly jobs in Germany and remote Europe. https://www.arbeitnow.com/api/job-board-api
import { fetchJson } from "../lib/http.js";
import { htmlToText } from "../lib/text.js";

export default {
  id: "arbeitnow", name: "Arbeitnow", home: "https://www.arbeitnow.com", ttlHours: 2,
  async fetchAll() {
    const out = [];
    for (let page = 1; page <= 3; page++) {
      const j = await fetchJson(`https://www.arbeitnow.com/api/job-board-api?page=${page}`);
      for (const x of j.data || []) {
        out.push({
          sourceId: x.slug, title: x.title, company: x.company_name, location: x.location || "",
          remote: !!x.remote, type: (x.job_types || [])[0] || "", url: x.url,
          postedAt: x.created_at ? new Date(x.created_at * 1000).toISOString() : null,
          salary: null, tags: x.tags || [], text: htmlToText(x.description),
        });
      }
      if (!j.links?.next) break;
    }
    return out;
  },
};
