<p align="center"><img src="assets/banner.png" alt="letmereach" width="100%"></p>

<p align="center"><a href="README.md">Türkçe</a> · <b>English</b></p>

# letmereach

A lead finder for Google Maps. Find businesses, pull their contact details and rank who needs you most. Runs with your own Google Maps API key.

What it does:

1. **Searches Google Maps.** Runs queries like "cafe Kadıköy Istanbul" through the official Places API (New) Text Search, walks through the result pages and de-duplicates businesses that show up in more than one query.
2. **Gets business details.** Name, category, address, phone, website, Google rating, review count and Maps link.
3. **Scans the website.** From the home page plus the contact and about pages it extracts emails, phone links, WhatsApp, Instagram, Facebook, LinkedIn (company and person), X, TikTok and YouTube.
4. **Helps you find the decision maker on LinkedIn.** For every business it builds a ready Google search link like `site:linkedin.com/in (owner OR founder OR CEO ...) "Business Name"`. It never sends a request to LinkedIn, never logs in and never scrapes it.
5. **Flags sales opportunities.** Signals such as "no website", "site is down", "low rating" and "few reviews" add up to an opportunity score, and the list is sorted by it.
6. **Writes a CSV and a JSON file** that open cleanly in Excel and Google Sheets.

No packages to install. Node.js is all you need.

> The command-line messages are in Turkish. The options, output columns and this guide are all you need to use it in English.

---

## 1. Get a Google Maps API key

1. Create a Google Cloud project and **link a billing account**: https://console.cloud.google.com/projectselector/billing
   (There is a monthly free tier, see "Cost" below. The API does not work without billing.)
2. Turn on **Places API (New)**: https://console.cloud.google.com/apis/library/places.googleapis.com and click **Enable**.
3. Open **Keys & Credentials**: https://console.cloud.google.com/projectselector/google/maps-apis/credentials
4. Click **Create credentials > API key**. Under **API restrictions** keep only **Places API (New)** selected and click **Create**.
5. Copy the key.

> Security: never share the key or commit it to GitHub (`.env` is already in `.gitignore`). An unrestricted key can call every Maps service and you pay for any misuse. You can also lock the key to your own IP address under **Application restrictions** in Cloud Console.

## 2. Install

Requires **Node.js 20.12 or newer** (check with `node --version`).

```bash
git clone https://github.com/pandnyr/letmereach.git
cd letmereach
cp .env.example .env
```

Open `.env` and add your key:

```
GOOGLE_MAPS_API_KEY=AIza...
```

Optional: to run `letmereach` from anywhere,

```bash
npm link
```

Without `npm link`, use `node src/cli.js` instead of `letmereach` in the commands below.

## 3. Usage

### See the plan first (free, sends no request)

```bash
letmereach search "cafe" --city Istanbul --areas "Kadıköy,Beşiktaş,Şişli" --dry-run
```

Shows how many queries will run, the maximum number of requests and which Google pricing SKU applies.

### Run a search

```bash
letmereach search "cafe" --city Istanbul --areas "Kadıköy,Beşiktaş,Şişli"
```

If a search could use more than 30 requests it asks for confirmation. Add `--yes` to skip the prompt.

### More examples

```bash
# Hair salons WITHOUT a website (for web agencies)
letmereach search "hair salon" --city Ankara --website none --lang en

# Restaurants rated below 4.0 with at least 20 reviews (for reputation management)
letmereach search "restaurant" --city Izmir --max-rating 3.9 --min-reviews 20

# Abroad: English results, United Kingdom region
letmereach search "dental clinic" --city London --lang en --region GB

# Several queries at once
letmereach search "real estate agency" "property consultant" --city Antalya --lang en

# Only places whose Google place type is "gym"
letmereach search "fitness" --city Bursa --type gym --strict-type

# Cheaper mode: name, address and Maps link only (no website/phone/rating)
letmereach search "cafe" --city Eskişehir --mode lite

# Run it every week and keep only businesses you have not seen before
letmereach search "cafe" --city Istanbul --areas Kadıköy --skip-seen
```

### With a campaign file

Save searches you run often as JSON. There are two examples in `campaigns/`:

```bash
letmereach run campaigns/ornek-kafeler.json --dry-run
letmereach run campaigns/ornek-kafeler.json
```

Command-line flags override the campaign file, for example `run campaign.json --max 20`.

| Field | Description |
|---|---|
| `name` | Name of the output file |
| `queries` | List of search terms |
| `city` | City (added to every query) |
| `areas` | Districts / neighbourhoods. Every query runs once per area |
| `maxPerQuery` | Max results per query (1-60) |
| `mode` | `full` (default) or `lite` |
| `enrich` | Website scan (`true` / `false`) |
| `type`, `strictType` | Google place type, and whether to return only that type |
| `language`, `region` | Result language and country code (`en`, `GB`) |
| `filters.minRating` / `maxRating` | Rating range |
| `filters.minReviews` / `maxReviews` | Review count range |
| `filters.website` | `any`, `required` (has a website), `none` (no website) |
| `filters.onlyOperational` | Drop closed businesses (default `true`) |
| `skipSeen` | Skip businesses found in earlier runs |
| `sort` | `score`, `rating`, `reviews`, `none` |
| `concurrency` | Number of websites scanned in parallel |
| `outDir` | Output folder |

### All options

```bash
letmereach --help
```

| Option | Description |
|---|---|
| `--city <city>` | City added to the query |
| `--areas <a,b,c>` | Districts. Each becomes its own query (gets past the 60 result cap) |
| `--max <n>` | Max results per query (1-60, default 60) |
| `--mode full\|lite` | `full`: includes website/phone/rating (default). `lite`: cheaper, name/address/link only |
| `--no-enrich` | Do not visit websites |
| `--min-rating`, `--max-rating` | Rating filters |
| `--min-reviews`, `--max-reviews` | Review count filters |
| `--website required\|none\|any` | Only with a website / only without / all |
| `--type <type>`, `--strict-type` | Google place type, and strict filtering by it |
| `--include-closed` | Keep closed businesses |
| `--skip-seen` | Skip businesses found before (`data/seen.json`) |
| `--sort score\|rating\|reviews\|none` | Sort order (default: opportunity score) |
| `--lang <code>`, `--region <code>` | Result language and country (default `tr`, `TR`) |
| `--concurrency <n>` | Websites scanned in parallel (default 5) |
| `--out <folder>` | Output folder (default `output`) |
| `--dry-run` | Show the plan without calling the API |
| `--yes` | Do not ask for confirmation |

## 4. Output

Every run writes two files to `output/`: `<name>-<date>.csv` and `<name>-<date>.json`.

| Column | Description |
|---|---|
| `name`, `category`, `address` | Business name, Google category, address |
| `phone` | Phone number on Google |
| `website` | Website on Google |
| `email` | Most likely email found on the site (addresses on the site's own domain first) |
| `all_emails`, `site_phones` | Every email and `tel:` link found on the site |
| `whatsapp`, `instagram`, `facebook`, `twitter`, `tiktok`, `youtube` | Social links found on the site |
| `linkedin_company`, `linkedin_person` | LinkedIn company / person links, if the site has them |
| `linkedin_search` | Ready Google search link to find the decision maker |
| `rating`, `review_count` | Google rating and review count |
| `opportunity_score`, `opportunity_signals` | Opportunity score and signals |
| `maps_url` | Google Maps link |
| `site_status` | `ok`, `no_website`, `timeout`, `error_404` and so on |
| `business_status` | `OPERATIONAL` etc. |
| `query`, `place_id`, `lat`, `lng`, `found_at` | Query that found it, Google ID, location, time found |

### Opportunity signals

Signal values in the output are in Turkish:

| Signal | Points | Meaning |
|---|---|---|
| `web_sitesi_yok` | 3 | No website on Google |
| `site_acilmiyor` | 3 | Website returns an error or does not load |
| `ucretsiz_site_altyapisi` | 2 | Free site builder subdomain (wixsite, business.site, blogspot...) |
| `dusuk_puan` | 2 | Rating below 4.0 |
| `https_yok` | 1 | Site opens over `http://` |
| `az_yorum` | 1 | Fewer than 20 reviews |
| `instagram_yok` | 1 | No Instagram link on the site |
| `email_bulunamadi` | 0 | No email found on the site (for information) |

The score is only for sorting. Which signal matters depends on what you sell: for a web agency it is `web_sitesi_yok`, for reputation management it is `dusuk_puan`. In those cases filter straight to that audience with `--website none` or `--max-rating`.

## 5. Cost

Every **page** is one request. A page returns up to 20 results. Google returns at most 60 results (3 pages) per query.

| Mode | Google SKU | Free per month | After that (per 1,000 requests) | Fields |
|---|---|---|---|---|
| `full` | Text Search Enterprise | 1,000 requests | ~$35 | name, address, link, type, **website, phone, rating, reviews** |
| `lite` | Text Search Pro | 5,000 requests | ~$32 | name, address, link, type |

Example: 2 queries × 5 areas × 60 results = 10 queries × 3 pages = **at most 30 requests**. With 1,000 free `full` requests a month you can run that search about 33 times (up to ~20,000 results; fewer in practice because duplicates are removed).

The website scan does not call Google and is free.

> Prices are taken from Google's pricing page (December 2026) and may change. Current prices: https://developers.google.com/maps/billing-and-pricing/pricing . To avoid surprise bills, set a **budget alert** in Cloud Console and a **daily quota cap** for Places API (New).

## 6. Tips

- **Use `--areas` to get past the 60 result cap.** "cafe Istanbul" returns at most 60 results. Split across 10 districts and you can get up to 600.
- **Phrase queries the way you would search on Google.** Variations like "cafe", "coffee shop" and "coffee roaster" bring up different businesses.
- **Valid `--type` values:** https://developers.google.com/maps/documentation/places/web-service/place-types (Table A)
- **Weekly routine:** run the same search with `--skip-seen` to get only newly opened or newly listed businesses. Seen places are stored in `data/seen.json`.
- **Start small:** begin with `--max 20` and one area, check the output, then scale up.

## 7. Legal note

This tool collects publicly available information. You are responsible for how you contact people with it. Check the rules that apply to commercial email, SMS and calls where you and your recipients are (for example GDPR, CAN-SPAM, or KVKK, Law No. 6563 and İYS in Turkey). Storing and using Google Maps data is subject to the Google Maps Platform Terms of Service: https://cloud.google.com/maps-platform/terms

## 8. Development

```bash
npm test
```

Tests never call the real Google API. They use a local server that fakes the Places API and a few websites, and cover paging, de-duplication, filters, the website scan and the CSV output end to end.

```
src/
  cli.js       command line, plan, flow, output
  places.js    Places API (New) Text Search client, paging, error messages
  enrich.js    website scan
  extract.js   email, phone, social and contact page extraction
  lead.js      row shape, LinkedIn search link, opportunity signals, filters
  csv.js       CSV writer
  util.js      .env loading, concurrency, seen.json
campaigns/     example campaign files
assets/        banner (SVG source + PNG)
test/          tests
```

License: MIT
