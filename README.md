# A Day On The Job

A free career exploration tool for people who aren't sure which path to take. Search or browse 923 careers,
filter by what you enjoy and how much preparation you want, then open a career to see:

- a short animated "day in the life" walkthrough
- the everyday tasks and technical skills
- typical pay (once pay data is added, see below)
- how to get started: education, training and experience
- recommended certifications, with links to the provider (every link is checked)
- similar careers to explore next

The information is general to each occupation, not to any employer or location.

## Run it locally

Requires Node.js 20 or newer.

```bash
npm install
npm start
```

Open http://localhost:3000. `npm run dev` restarts the server when a file changes.

The site is entirely static files in `public/` (the data is prebuilt into `public/data/`), so `npm start` is only
a tiny file server. Any static host can serve the same folder.

## Put it online for free

Any free static host works, with no build step and no server:

- **Render**: connect the repository; `render.yaml` sets up a free static site.
- **GitHub Pages**: push the repository to GitHub, then in Settings > Pages set Source to "GitHub Actions".
  `.github/workflows/pages.yml` publishes `public/` on every push, at `https://<your-username>.github.io/<repo>/`.
- **Netlify or Cloudflare Pages**: publish the `public/` folder.

## Where the data comes from

| What | Source | Key needed |
|---|---|---|
| Careers, tasks, skills, interests, education, preparation, similar careers, other job titles | O\*NET 31.0 database (U.S. Department of Labor, CC BY 4.0) | No |
| Typical pay | BLS Occupational Employment and Wage Statistics (the figures in the Occupational Outlook Handbook) | No (a free key raises the daily limit) |
| Day-in-the-life scenes and certification picks | Built-in templates from O\*NET tasks, or Claude if you add a key | No (Claude is optional and paid) |
| Certifications | `data/certs.json`, a hand-checked catalog of 52 certifications | No |

## Rebuilding the data

You only need these to refresh or improve the data; the repository already includes a built copy.

```bash
npm run data:onet     # download the O*NET database and build data/onet.json and data/titles.json
npm run data:wages    # download BLS pay into data/wages.json (resumes where it stopped; see below)
npm run check-links   # check every certification link; broken links are left out of the site
npm run build         # write day scenes and cert picks (data/generated.json), then build public/data
npm test
```

**Pay.** BLS allows 25 requests a day without a key, which covers about 200 careers a day. Either run
`npm run data:wages` on a few days in a row, or get a free key at https://data.bls.gov/registrationEngine/,
put it in `.env` as `BLS_API_KEY`, and it finishes in one run. Then run `npm run build:site`.

**Claude.** With `ANTHROPIC_API_KEY` in `.env`, `npm run generate` replaces the template scenes with ones Claude
writes, once per career (about 900 calls), and keeps templates for any call that fails. Certifications are
always chosen from the checked catalog, so Claude cannot introduce an unchecked link.

## Project layout

```
public/            the site (index.html, css/, js/, data/)
  js/app.js        search, filters and career pages
  js/search.js     in-browser search over official and everyday job titles
  js/player.js     the day-in-the-life player
server.js          static file server for `npm start`
lib/               shared code for the build scripts (O*NET, BLS, certifications, templates, Claude)
scripts/           data download and build steps
data/              build inputs and outputs (raw downloads in data/raw are not committed)
test/              npm test
```
