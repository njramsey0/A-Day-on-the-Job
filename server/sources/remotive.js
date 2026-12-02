// Remotive: free, no key. Remote jobs. Terms: credit Remotive, link back to the listing, fetch at most ~4 times a day.
// https://remotive.com/api-documentation
import { fetchJson } from "../lib/http.js";
import { htmlToText } from "../lib/text.js";

export default {
  id: "remotive", name: "Remotive", home: "https://remotive.com", ttlHours: 6,
  async fetchAll() {
    const j = await fetchJson("https://remotive.com/api/remote-jobs", { timeoutMs: 25000 });
    return (j.jobs || []).map(x => ({
      sourceId: String(x.id), title: x.title, company: x.company_name,
      location: x.candidate_required_location || "Remote", remote: true, type: (x.job_type || "").replace(/_/g, " "),
      url: x.url, postedAt: x.publication_date ? new Date(x.publication_date + "Z").toISOString() : null,
      salary: x.salary ? { text: x.salary } : null, tags: x.tags || [], text: htmlToText(x.description),
    }));
  },
};
