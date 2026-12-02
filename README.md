# A Day On The Job

Search live job listings, watch a short "day in the life" preview, then read the tasks, technical skills,
typical pay, and recommended certifications for each role.

Everything runs on free data. No API key is required.

## Run it locally

Requires Node.js 20 or newer.

```bash
npm install
npm start
```

Open http://localhost:3000. The first page load fetches live listings, which takes a few seconds; after that,
listings are served from a local cache and refreshed in the background.

For development, `npm run dev` restarts the server when a file changes.

## Where the data comes from

| What | Source | Key needed |
|---|---|---|
| Job listings | Arbeitnow, Remotive, Jobicy, Himalayas, The Muse | No |
| Job listings (optional) | Adzuna | Free developer key |
| Tasks, skills, occupation matching | O\*NET 31.0 database (U.S. Dept. of Labor, CC BY 4.0) | No |
| Typical pay | BLS Occupational Employment and Wage Statistics (the figures the Occupational Outlook Handbook uses) | No (optional free key raises limits) |
| Day-in-the-life scenes | Built-in templates from O\*NET tasks, or Claude if you add a key | No (Claude is optional and paid) |
| Certifications | Curated catalog in `data/certs.json`, link-checked | No |

How it fits together:

- **Listings.** The server downloads each job board on its own schedule (Remotive every 6 hours, as its
  terms ask; others every 2-3 hours), saves a copy to `data/cache/listings`, and searches that copy locally.
  Searching never calls the job APIs. If a board fails, the site keeps the last good copy, shows the other
  boards, and lists the unavailable board under the search box.
- **Matching.** Each listing title is cleaned ("Senior Nurse (m/w/d) - Berlin" becomes "nurse"; common
  German, Portuguese, and Spanish job words are translated) and matched against about 51,000 O\*NET job titles.
  Weak matches are labeled "closest matching occupation" on the page.
- **Generation.** Scenes and certification picks are generated once per job title and cached in
  `data/cache/generated`. Both generators only pick certifications from the vetted catalog, so every link shown
  has passed the link checker.
- **Pay.** Fetched from the BLS API the first time an occupation is viewed, then cached. To avoid live BLS
  calls entirely, run `npm run data:wages` once (see below).

Every job page credits the job board and links to the original listing, as Remotive and Jobicy require.

## Optional settings

Copy `.env.example` to `.env` and fill in what you want. All of these are optional.

| Variable | What it does |
|---|---|
| `ANTHROPIC_API_KEY` | Use Claude to write the day scenes and pick certifications. **Costs money per call**, but each title is generated only once. Without it the free templates are used. |
| `CLAUDE_MODEL` | Claude model id. Default `claude-opus-5-5`. A smaller model such as `claude-haiku-5-5` costs much less. |
| `BLS_API_KEY` | Free key from https://data.bls.gov/registrationEngine/. Raises the BLS limit from 25 to 500 requests a day. |
| `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` | Free keys from https://developer.adzuna.com. Turns on Adzuna listings. |
| `ADZUNA_COUNTRY` | Adzuna country code, default `us`. |
| `DISABLE_SOURCES` | Comma-separated sources to turn off, e.g. `themuse,himalayas`. |
| `PORT` | Port to listen on, default `3000`. |
| `CACHE_DIR` | Where cached listings, pay, and generated content go. Default `data/cache`. |

If Claude fails for any reason (bad key, refusal, network), the page falls back to templates and tries Claude
again for that title an hour later.

## Maintenance scripts

```bash
npm run check-links   # check every certification link; exits with an error if any are broken
npm run data:wages    # download BLS pay for all occupations into data/wages.json (resumable)
npm run data:onet     # re-download O*NET tables and rebuild data/occupations.json and data/titles.json
npm test              # offline tests for matching, parsing, templates, and caching
```

**Link checking.** `npm run check-links` writes `data/link-report.json`. The site hides any link marked
`broken` until you fix it in `data/certs.json`. Results:

- `ok` / `redirected`: the link works.
- `blocked`: the site refuses automated checks (HTTP 403). The link usually works in a browser. Check these by
  hand; they are not hidden.
- `unreachable`: a network error on your side, not proof the link is dead. Run the check again.
- `broken`: 404, 410, a dead domain, or a redirect to an error page. Hidden on the site.

Run it before every deploy.

**Pay data.** Without a key, BLS allows 25 requests a day per IP address, which covers about 200
occupations a day, so the full download takes about four days of re-running. With a free `BLS_API_KEY` it
finishes in one run. Until then, pay is fetched live per occupation and cached.

## Deploy for free

The app is one Node process with no database, so any free Node host works. A `render.yaml` is included for
[Render](https://render.com)'s free web service:

1. Push this folder to a GitHub repository.
2. In Render, choose **New > Blueprint** and pick the repository. It reads `render.yaml`.
3. Optionally add `BLS_API_KEY` (free) in the Render dashboard. Leave `ANTHROPIC_API_KEY` unset to stay free.

Things to know about free hosting:

- Free Render services sleep after 15 minutes without traffic, and the first visit afterward takes about a minute.
- The free disk is wiped on every restart and deploy, so cached listings and pay are fetched again. Generated
  scenes are cheap to rebuild with templates. Run `npm run data:wages` locally and commit `data/wages.json` so
  pay never depends on live BLS calls.
- The Muse and some certification sites block requests from cloud servers. The site reports The Muse as
  unavailable and keeps working.

## Project layout

```
public/            the site (index.html, css/styles.css, js/app.js, js/player.js, js/api.js)
server/            Node HTTP server, no framework
  index.js         routes and static files
  sources/         one adapter per job board, plus the aggregator (index.js)
  occupations.js   title-to-occupation matching
  wages.js         BLS pay lookup
  certs.js         certification catalog and link status
  generate/        templates.js (free), claude.js (optional), index.js (cache)
scripts/           data download, build, and link-check scripts
data/              occupations.json, titles.json, certs.json, link-report.json, cache/
test/              node:test suite
```

## Credits

Occupation data from [O\*NET OnLine](https://www.onetonline.org) by the U.S. Department of Labor, Employment
and Training Administration (USDOL/ETA), used under the CC BY 4.0 license. Pay data from the U.S. Bureau of
Labor Statistics. Listings belong to the job boards credited on each page.
