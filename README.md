# Who gets the demo?

You built a voice AI for SaaS onboarding. The demo works. Which founders would you show it to?

I tested [Monid’s Free People API](https://monid.ai/lp/free-people-api) with three founder searches. **15 results → 13 distinct LinkedIn profiles → $0.00 charged.** Two people turned up twice. This is a shortlist to research. Nobody was contacted.

## Replay the test

With Node.js 22 or newer, run the following in a terminal. No dependencies, account or network calls are needed for the replay after cloning.

```sh
git clone https://github.com/fedewedreamlabsio/who-gets-the-demo.git
cd who-gets-the-demo
node demo.mjs
```

[The sample](sample.json) preserves the query text, status, timings, costs, rank and overlap from December 14, 2026. Each profile has an anonymous ID assigned in first-seen order. The sample contains no names, profile links or credentials.

| Title | Keywords | Rows | New profiles | Time | Charge |
|---|---|---:|---:|---:|---:|
| Founder | indie app | 5 | 5 | 7.7 s | $0.00 |
| Founder | bootstrapped SaaS | 5 | 5 | 4.5 s | $0.00 |
| Founder | indie SaaS | 5 | 3 | 3.8 s | $0.00 |

The search response held an array at `output.people`. Counting the top-level `resultCount` would have given me **one** for each request. I counted the people and deduplicated their LinkedIn profile URLs instead.

### Did anyone ask for help?

I also tried three searches by description for founders asking about first users, launch distribution, or a short launch video. All three returned HTTP 404 after 64–67 seconds. The provider groups no matches and timeouts together. I couldn't verify a dated request for that help from any of the 13 profiles. Check fit and interest before treating a profile as a lead.

## Try your own audience

The live option calls only `sft /free/linkedin/search`. Set `MONID_API_KEY` in your local environment using your secret manager. The key needs permission to list and create runs. Never paste the key into source, screenshots or issues.

One niche, up to five profiles per request. For example, try a restaurant search with the following filters. This is an example, separate from the recorded test.

```sh
node demo.mjs --live --title Founder --keywords restaurant --location Copenhagen
```

To repeat only the three recorded title searches, run `node demo.mjs --live`. The output stays in your terminal. Missing or unusable profile links are counted separately.

**Check pricing and workspace limits before using live mode.** The script checks the recent run history and the current zero-price quote before each search. It stops on an unexpected price, incomplete history, low quota headroom or an error. It never switches providers or retries. These are client checks. Only the offline replay guarantees no API spend. Live results, availability and limits can change.

[Inspect an endpoint](https://docs.monid.ai/api/inspect.html) · [Check charges in Monid](https://app.monid.ai/usage) · [Read run status](https://docs.monid.ai/api/runs.html)

## Verify locally

```sh
node --test demo.test.mjs
```

Tests use fixtures and a mock transport. The original measurements came from authenticated requests to the two free routes. No email enrichment, scraping or messaging is included.

*Disclosure — Monid asked me to share a use case for its Free People API.*
