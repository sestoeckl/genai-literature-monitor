# GenAI Literature Monitor

A standalone Google Apps Script adaptation of Research Lit Digest. It searches Semantic Scholar and PsyArXiv for research on generative AI, mental health, and development. It deduplicates and scores papers, writes results to a Google Sheet, and sends daily and weekly digests. Optional Anthropic enrichment extracts structured fields from abstracts.

## Set up an independent instance

1. Create a new blank Google Sheet. Copy the spreadsheet ID from its URL, between `/d/` and `/edit`.
2. Create a new standalone Apps Script project. Paste `Code.gs` into its code file. Add an HTML file named `Dashboard` and paste `Dashboard.html` into it. In **Project Settings**, enable showing the manifest in the editor, then paste `appsscript.json` into the manifest.
3. Under **Project Settings → Script Properties**, add:

   | Property | Value |
   | --- | --- |
   | `SPREADSHEET_ID` | ID of your new spreadsheet |
   | `DIGEST_EMAIL` | Your test inbox or intended primary digest address |
   | `S2_API_KEY` | Your Semantic Scholar key if available. Unauthenticated requests may be rate-limited. |
   | `ANTHROPIC_API_KEY` | Optional key for Claude enrichment. When configured, selected abstracts or text you submit for enrichment are sent to Anthropic. |

4. Run `testAPIKeys` from the editor to check which keys are configured. Then run `runDailyLiteratureSearch` once and authorize the permissions requested by Apps Script. This run calls the search services, creates the **Literature Table** tab in your new sheet if needed, and can send a digest to your configured address. Check **Executions**, the sheet, and your inbox. `runWeeklyDigest` summarizes the available recent rows.
5. After the manual check, run `setupTriggers` to schedule the daily and Saturday runs in this Apps Script project. The default is the 8 a.m. Pacific window. Google can choose the exact minute within the hour. Change `TRIGGER_HOUR` and `TIMEZONE` in `Code.gs` before installing if needed.
6. For the optional dashboard, deploy the new project as a web app with **Execute as me** and **Who has access → Only myself**. The dashboard can modify the configured worksheet. The scheduled searches and email digests work without a dashboard deployment.

Tracked authors, favorite authors, and recommendation seeds start empty. You can configure them in `Code.gs` or mark exemplars in the dashboard to seed recommendations. Script Properties, recipient lists, deployment links, spreadsheet data, PDF folders, and triggers are specific to each instance.

## Tests

Run `node --test monitor.test.cjs` with Node.js 18 or later. Tests use synthetic data and mocked Apps Script services. They cover isolation, worksheet initialization, scheduling, access checks, deduplication, and parsing. To validate Google authorization and live API access, follow the manual setup steps using your new project and test inbox.

## Provenance

The source monitor was documented in August 2026. The GitHub repository was originally created on June 13, 2025, for an earlier project and later repurposed for this monitor. GitHub commit timestamps record when this sanitized adaptation was added.
