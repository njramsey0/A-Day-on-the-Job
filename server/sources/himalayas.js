// Himalayas: free, no key (rate limited). Remote jobs. https://himalayas.app/api
import { fetchJson } from "../lib/http.js";
import { htmlToText } from "../lib/text.js";

export default {
  id: "himalayas", name: "Himalayas", home: "https://himalayas.app", ttlHours: 3,
  async fetchAll() {
    const out = [];
    let cursor = "";
    for (let page = 0; page < 5; page++) {
      let j;
      try {
        j = await fetchJson(`https://himalayas.app/jobs/api?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      } catch (e) {
        if (out.length) break; // keep what we have if a later page is rate limited
        throw e;
      }
      if (j.ok === false) { if (out.length) break; throw new Error(String(j.errors || "Himalayas error")); }
      for (const x of j.jobs || []) {
        out.push({
          sourceId: x.guid || x.applicationLink, title: x.title, company: x.companyName,
          location: (x.locationRestrictions || []).join(", ") || "Remote", remote: true, type: x.employmentType || "",
          url: x.applicationLink || x.guid, postedAt: x.pubDate ? new Date(x.pubDate * 1000).toISOString() : null,
          salary: x.minSalary || x.maxSalary ? { min: x.minSalary, max: x.maxSalary, currency: x.currency, period: x.salaryPeriod } : null,
          tags: x.categories || [], text: htmlToText(x.excerpt || x.description),
        });
      }
      cursor = j.nextCursor;
      if (!cursor) break;
    }
    return out;
  },
};
