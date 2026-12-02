// Jobicy: free, no key. Remote jobs. Terms: credit Jobicy with a link and send applicants to the original URL.
// https://jobi.cy/apidocs
import { fetchJson } from "../lib/http.js";
import { htmlToText } from "../lib/text.js";

export default {
  id: "jobicy", name: "Jobicy", home: "https://jobicy.com", ttlHours: 3,
  async fetchAll() {
    const j = await fetchJson("https://jobicy.com/api/jobs?count=100");
    return (j.jobs || []).map(x => ({
      sourceId: String(x.id), title: htmlToText(x.jobTitle), company: x.companyName,
      location: x.jobGeo || "Remote", remote: true, type: (x.jobType || [])[0] || "", url: x.url,
      postedAt: x.pubDate ? new Date(x.pubDate).toISOString() : null,
      salary: x.salaryMin || x.salaryMax ? { min: x.salaryMin, max: x.salaryMax, currency: x.salaryCurrency, period: x.salaryPeriod } : null,
      tags: x.jobIndustry || [], text: htmlToText(x.jobExcerpt || x.jobDescription),
    }));
  },
};
