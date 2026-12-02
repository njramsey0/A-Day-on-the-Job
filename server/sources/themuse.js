// The Muse: free, no key needed for low volume. https://www.themuse.com/developers/api/v2
// Note: The Muse sits behind Cloudflare bot protection and refuses many cloud-server IPs; failures are reported, not fatal.
import { fetchJson } from "../lib/http.js";
import { htmlToText } from "../lib/text.js";

export default {
  id: "themuse", name: "The Muse", home: "https://www.themuse.com", ttlHours: 3,
  async fetchAll() {
    const out = [];
    for (let page = 0; page < 5; page++) {
      const j = await fetchJson(`https://www.themuse.com/api/public/jobs?page=${page}&descending=true`);
      for (const x of j.results || []) {
        const locs = (x.locations || []).map(l => l.name);
        out.push({
          sourceId: String(x.id), title: x.name, company: x.company?.name || "",
          location: locs.join(", "), remote: locs.some(l => /remote|flexible/i.test(l)),
          type: x.type || "", url: x.refs?.landing_page,
          postedAt: x.publication_date || null, salary: null,
          tags: (x.categories || []).map(c => c.name), text: htmlToText(x.contents),
        });
      }
      if (page + 1 >= (j.page_count || 0)) break;
    }
    return out;
  },
};
