// ============================================================
// GenAI Mental Health Literature Monitor — v7
// ============================================================
// FEATURES:
//   1. Daily keyword search (Semantic Scholar)
//   2. Recommendations API (seed with your canonical papers)
//   3. Author tracking (key researchers in your field)
//   4. PsyArXiv preprint coverage (OSF API)
//   5. Weekly Saturday digest (top 20 from the week)
//   6. Claude API — auto-extracts Population, Methods, Measures,
//      Key Findings from abstracts (HIGH + MEDIUM papers only)
//   7. "Top 3 to Read Today" section in daily email (email only)
//   8. Score calibration utility
// ============================================================
//
// ── ONE-TIME SETUP (required before first run) ───────────────
// Both API keys are stored as Script Properties//
//   Apps Script editor → ⚙ Project Settings → Script Properties
//   Add two properties:
//   Name: ANTHROPIC_API_KEY    
//   Name: S2_API_KEY          

const CONFIG = {
  get EMAIL() { return requiredProperty_("DIGEST_EMAIL"); },
  SHEET_NAME: "Literature Table",
  TRIGGER_HOUR: 8,
  TIMEZONE: "America/Los_Angeles",
  MIN_YEAR: 2024,
  MAX_RESULTS_PER_QUERY: 10,
  DEDUP_BY_TITLE: true,
  WEEKLY_TOP_N: 20,
  PSYARXIV_LOOKBACK_DAYS: 7,
  FAVORITE_AUTHORS: [],

  // Claude extraction settings
  CLAUDE_MODEL: "claude-haiku-4-5-20251001",  // fast + cost-efficient for extraction
  CLAUDE_EXTRACT_TIERS: ["HIGH", "MEDIUM"],   // only extract for these tiers
  CLAUDE_MIN_ABSTRACT_LENGTH: 100,            // skip abstracts too short to parse
  CLAUDE_MAX_TOKENS: 400,                     // sufficient for 4 concise fields

  HIGH_RELEVANCE_KEYWORDS: [
    "adolescent", "youth", "teenager", "teen", "young people", "emerging adult",
    "adolescence", "young person", "young adult", "college student",
    "secondary school student", "high school student",
    "emotion regulation", "emotional support", "emotions", "mental health", "mental wellbeing",
    "mental well-being", "wellbeing", "well-being", "emotional disorder", "depression", "anxiety",
    "emotion dysregulation", "emotional distress", "psychological distress", "mental distress", 
    "behavioral health","psychological wellbeing", "psychological well-being", "depressive symptoms", 
    "anxiety symptoms", "stress", "perceived stress", "distress", "suicidal ideation", "self-harm", "self-injury","crisis support", "psychopathology", "internalizing symptoms",
    "PHQ","GAD", "Perceived Stress Scale", "WHODAS", "Kessler", "UCLA loneliness scale", "social development", "social functioning", "loneliness", "attachment", "parasocial",
    "generative AI", "large language model", "LLM", "ChatGPT", "Claude",
    "AI companion", "chatbot", "conversational agent", "genAI", "GAI", "generative artificial intelligence", "large language models", "LLMs", "foundation model", "foundation models", "conversational AI", "AI-generated response", "AI-generated advice", "Gemini", "friendship", "bonding", "social connection", "virtual friend", "virtual boyfriend", "virtual girlfriend", "AI friend", "interpersonal functioning", "social wellbeing", "social well-being", "social connectedness", "social isolation", "belonging", "belongingness","peer relationship", "peer relationships", "peer support","social support", "perceived social support", "relationship quality", "interpersonal relationship", "social interaction", "social cognition", "social comparison","help-seeking", "help seeking", "support-seeking", "support seeking", "mental health help-seeking", "emotional help-seeking", "self-disclosure", "emotional disclosure", "disclosure", "support provision", "help-providing", "help providing", "informal support",
    "AI companionship", "companion chatbot", "social chatbot", "mental health chatbot", "therapy chatbot", "therapeutic chatbot", "support chatbot", "relational agent", "relational agents", "embodied conversational agent", "digital human", "virtual agent", "virtual companion", "AI therapist", "AI counselor", "AI counsellor", "AI coach", "human-AI interaction", "human–AI interaction", "human-computer interaction", "human–computer interaction", "human-agent interaction", "human-machine communication", "AI-mediated communication", "computer-mediated communication", "anthropomorphism", "social presence", "co-presence","rapport", "empathy", "perceived empathy", "therapeutic alliance", "working alliance", "relational bond","trust in AI", "AI trust", "perceived humanness", "perceived agency", "perceived intelligence",
    "emotional dependency", "emotional dependence", "AI dependency", "overreliance", "over-reliance",   "problematic AI use", "compulsive use", "misinformation", "harmful advice", "crisis response"
  ],

  SEARCH_QUERIES: [
    "generative AI adolescent mental health wellbeing",
    "LLM chatbot emotion regulation",
    "AI companion bonding attachment parasocial",
    "AI virtual friend social development adolescent",
    "large language model emotional support",
    "ChatGPT mental health therapy wellbeing",
    "conversational AI emotional connection relationship",
    "generative AI loneliness social connection",
    "AI chatbot parasocial relationship bond",
    "AI companion social behavior youth",
    "generative AI social skills development",
    "AI chatbot friendship social isolation",
    "conversational agent psychological wellbeing adolescent"
  ]
};

// ============================================================
// RECOMMENDATION SEED PAPERS
// ============================================================
// HOW TO ADD A SEED PAPER:
//   1. Find the paper on https://www.semanticscholar.org
//   2. Copy the alphanumeric ID from the URL:
//      semanticscholar.org/paper/Title-Here/a1b2c3d4e5f6...
//                                           ^^^^^^^^^^^^^^^^ this part
//   3. Uncomment a line and replace PLACEHOLDER with that ID
// Start with 3-10 papers that best represent your research area.
// ============================================================
const RECOMMENDATION_SEED_PAPERS = [
  // { title: "Your core paper 1", id: "PLACEHOLDER" },
  // { title: "Your core paper 2", id: "PLACEHOLDER" },
  // { title: "Your core paper 3", id: "PLACEHOLDER" },
  // { title: "Your core paper 4", id: "PLACEHOLDER" },
  // { title: "Your core paper 5", id: "PLACEHOLDER" },
];

// ============================================================
// TRACKED AUTHORS
// ============================================================
// HOW TO FIND A SEMANTIC SCHOLAR AUTHOR ID:
//   Option A: Search on semanticscholar.org, click profile,
//     copy the number at the end of the URL:
//     semanticscholar.org/author/First-Last/XXXXXXXXX
//   Option B: Paste in browser and find "authorId":
//     https://api.semanticscholar.org/graph/v1/author/search?query=FIRSTNAME+LASTNAME&fields=name,affiliations,paperCount
//
// Set id to null to skip until you have the ID.
// ============================================================
const TRACKED_AUTHORS = [];

// ============================================================
// JOURNAL TIERS
// ============================================================
const JOURNAL_TIERS = [
  { score: 50, venues: ["Nature", "Science", "The Lancet", "JAMA", "BMJ", "Proceedings of the National Academy of Sciences", "PNAS"] },
  { score: 40, venues: ["Lancet Psychiatry", "Lancet Digital Health", "Nature Medicine", "Nature Mental Health", "Nature Human Behaviour", "JAMA Psychiatry", "JAMA Network Open", "npj Mental Health Research", "npj Digital Medicine"] },
  { score: 30, venues: ["Psychological Science", "Perspectives on Psychological Science", "Clinical Psychological Science", "American Journal of Psychiatry", "Psychological Medicine", "BMJ Mental Health", "Journal of Child Psychology and Psychiatry", "Journal of the American Academy of Child and Adolescent Psychiatry", "JAACAP", "Child Development", "Developmental Psychology", "Developmental Science", "Journal of Personality and Social Psychology", "PLOS ONE", "PLOS Mental Health", "Social Science & Medicine", "World Psychiatry"] },
  { score: 20, venues: ["Journal of Adolescent Health", "Journal of Youth and Adolescence", "Adolescent Research Review", "Pediatrics", "Academic Pediatrics", "Depression and Anxiety", "Journal of Affective Disorders", "Behaviour Research and Therapy", "Internet Interventions", "JMIR Mental Health", "JMIR", "Journal of Medical Internet Research", "Computers in Human Behavior", "Cyberpsychology, Behavior, and Social Networking", "Journal of Technology in Behavioral Science"] },
  { score: 10, venues: ["CHI", "CSCW", "FAccT", "UIST", "IUI", "Proceedings of the ACM", "ACM Transactions", "IEEE Transactions", "IEEE Pervasive Computing", "Human-Computer Interaction", "International Journal of Human-Computer Studies", "Personal and Ubiquitous Computing", "Behaviour & Information Technology", "Social Media + Society", "New Media & Society", "Telematics and Informatics", "Information, Communication & Society"] }
];

// ============================================================
// SHEET COLUMNS
// ============================================================
const COLUMNS = [
  "Date Added",        // A
  "Relevance Tag",     // B
  "Relevance Score",   // C
  "Title",             // D
  "Authors",           // E
  "Year",              // F
  "Venue / Journal",   // G
  "Abstract",          // H
  "Population",        // I  — auto-filled by Claude (HIGH/MEDIUM)
  "Methods",           // J  — auto-filled by Claude (HIGH/MEDIUM)
  "Measures",          // K  — auto-filled by Claude (HIGH/MEDIUM)
  "Key Findings",      // L  — auto-filled by Claude (HIGH/MEDIUM)
  "Citation Count",    // M
  "Open Access PDF",   // N
  "DOI / URL",         // O
  "Source",            // P
  "Search Query",      // Q
  "Paper ID",           // R  — hidden, deduplication
  "Tags"               // S  — topic tags (computed at insert)
];

// ============================================================
// MAIN ENTRY POINT
// ============================================================
function runDailyLiteratureSearch() {
  console.log("=== Daily Literature Search ===");
  const ss    = getOrCreateSpreadsheet();
  const sheet = getOrCreateSheet(ss);
  const seenIds    = new Set(getExistingPaperIds(sheet));
  const seenTitles = new Set(CONFIG.DEDUP_BY_TITLE ? getExistingTitles(sheet) : []);
  try { dashGetExcludedIds_().forEach(function(id){ seenIds.add(String(id)); }); dashGetExcludedTitles_().forEach(function(t){ seenTitles.add(t); }); } catch (e) {}
  const newPapers  = [];

  console.log(`Dedup: ${seenIds.size} existing IDs loaded.`);

  // 1 — Keyword searches
  for (const query of CONFIG.SEARCH_QUERIES) {
    console.log(`S2 search: "${query}"`);
    try {
      const papers = searchSemanticScholar(query);
      let added = 0;
      for (const paper of papers) {
        if (addIfNew(paper, seenIds, seenTitles, newPapers, { source: "S2 Keyword", query })) added++;
      }
      console.log(`  -> ${added} new`);
    } catch (e) { console.error(`  Error: ${e.message}`); }
    Utilities.sleep(2000);
  }

  // 2 — Recommendation seeds
  const activeSeeds = RECOMMENDATION_SEED_PAPERS.filter(p => p.id && p.id !== "PLACEHOLDER");
  try { dashGetExemplarIds_().forEach(function(id){ if (id && String(id).indexOf(":") === -1) activeSeeds.push({ id: String(id) }); }); } catch (e) {}
  if (activeSeeds.length > 0) {
    console.log(`Fetching recommendations from ${activeSeeds.length} seeds...`);
    try {
      const recPapers = fetchRecommendations(activeSeeds);
      let added = 0;
      for (const paper of recPapers) {
        if (addIfNew(paper, seenIds, seenTitles, newPapers, { source: "Recommendation", query: "seed-based" })) added++;
      }
      console.log(`  -> ${added} new from recommendations`);
    } catch (e) { console.error(`  Recommendations error: ${e.message}`); }
    Utilities.sleep(2000);
  }

  // 3 — Author tracking
  const activeAuthors = TRACKED_AUTHORS.filter(a => a.id !== null);
  console.log(`Author tracking: ${activeAuthors.length} active`);
  for (const author of activeAuthors) {
    try {
      const papers = fetchAuthorPapers(author.id);
      let added = 0;
      for (const paper of papers) {
        if (addIfNew(paper, seenIds, seenTitles, newPapers, { source: `Author: ${author.name}`, query: author.name })) added++;
      }
      if (added > 0) console.log(`  ${author.name}: ${added} new`);
    } catch (e) { console.error(`  ${author.name}: ${e.message}`); }
    Utilities.sleep(1500);
  }

  // 4 — PsyArXiv
  console.log("Searching PsyArXiv...");
  for (const query of ["generative AI mental health", "AI chatbot emotion regulation", "AI companion adolescent wellbeing"]) {
    try {
      const papers = searchPsyArXiv(query);
      let added = 0;
      for (const paper of papers) {
        if (addIfNew(paper, seenIds, seenTitles, newPapers, { source: "PsyArXiv", query })) added++;
      }
      if (added > 0) console.log(`  PsyArXiv "${query}": ${added} new`);
    } catch (e) { console.error(`  PsyArXiv: ${e.message}`); }
    Utilities.sleep(1000);
  }

  // Sort: HIGH > MEDIUM > BROAD, then by score
  newPapers.sort((a, b) => {
    const order = { HIGH: 0, MEDIUM: 1, BROAD: 2 };
    const diff  = order[a.relevanceTag] - order[b.relevanceTag];
    return diff !== 0 ? diff : b.relevanceScore - a.relevanceScore;
  });

  console.log(`Total new papers: ${newPapers.length}`);

  // 5 — Claude extraction (HIGH + MEDIUM only)
  const toExtract = newPapers.filter(p =>
    CONFIG.CLAUDE_EXTRACT_TIERS.includes(p.relevanceTag) &&
    (p.abstract || "").length >= CONFIG.CLAUDE_MIN_ABSTRACT_LENGTH
  );
  if (toExtract.length > 0) {
    console.log(`Claude extraction: ${toExtract.length} papers...`);
    extractTableDataWithClaude(toExtract);
  }

  if (newPapers.length > 0) {
    const firstNewRow = sheet.getLastRow() + 1;
    appendPapersToSheet(sheet, newPapers);
    applySheetFormatting(sheet, firstNewRow);
  }

  sendDailyDigest(newPapers, ss.getUrl());
  console.log("Done.");
}

// ============================================================
// CLAUDE API — ABSTRACT EXTRACTION
// ============================================================
function extractTableDataWithClaude(papers) {
  const apiKey = PropertiesService.getScriptProperties().getProperty("ANTHROPIC_API_KEY");
  if (!apiKey) {
    console.warn("Claude extraction skipped: ANTHROPIC_API_KEY not set in Script Properties.");
    console.warn("Setup: Project Settings (gear icon) -> Script Properties -> Add ANTHROPIC_API_KEY");
    return;
  }

  let successCount = 0;
  let failCount    = 0;

  for (const paper of papers) {
    try {
      const extracted = callClaudeExtract(paper, apiKey);
      if (extracted) {
        paper._population  = extracted.population  || "";
        paper._methods     = extracted.methods     || "";
        paper._measures    = extracted.measures    || "";
        paper._keyFindings = extracted.keyFindings || "";
        successCount++;
      }
    } catch (e) {
      console.error(`  Failed "${(paper.title||"").substring(0,50)}": ${e.message}`);
      failCount++;
    }
    Utilities.sleep(500);
  }

  console.log(`  Extraction: ${successCount} success, ${failCount} failed`);
}

function callClaudeExtract(paper, apiKey) {
  const payload = {
    model: CONFIG.CLAUDE_MODEL,
    max_tokens: CONFIG.CLAUDE_MAX_TOKENS,
    system: `You are a precise scientific literature analyst for psychology and technology research.
Extract exactly four structured fields from academic paper abstracts.

STRICT RULES:
- Extract ONLY what is explicitly stated. Never infer, assume, or fill gaps.
- If a field is not stated in the abstract, output exactly: Not reported
- Maximum conciseness. Use noun phrases, not full sentences, unless unavoidable.
- No lead-ins like "The study examined" or "Authors found". Start with the content itself.
- Population: include N, age, demographic descriptors, and sample type if stated.
- Methods: study design first (RCT, cross-sectional, qualitative, etc.), then procedure.
- Measures: list named instruments and constructs only (e.g. PHQ-9, UCLA Loneliness Scale).
- Key Findings: primary result(s) only; include effect sizes, confidence intervals, p-values exactly as reported.
- Respond ONLY with valid JSON. No markdown, no preamble, no explanation.`,
    messages: [{
      role: "user",
      content: `Extract structured data from this abstract.

TITLE: ${paper.title || ""}
VENUE: ${paper.venue || ""}
YEAR: ${paper.year || ""}
ABSTRACT:
${paper.abstract || ""}

Return ONLY this JSON:
{
  "population": "<N, age, demographics, sample type — or: Not reported>",
  "methods": "<study design + procedure — or: Not reported>",
  "measures": "<named instruments/scales/constructs — or: Not reported>",
  "keyFindings": "<primary result(s) with exact statistics if given — or: Not reported>"
}`
    }]
  };

  const response = UrlFetchApp.fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01"
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  const code = response.getResponseCode();
  if (code !== 200) {
    throw new Error(`Claude API ${code}: ${response.getContentText().substring(0, 200)}`);
  }

  const data    = JSON.parse(response.getContentText());
  const rawText = (data.content || []).find(b => b.type === "text")?.text || "";
  const clean   = rawText.replace(/```json|```/g, "").trim();

  try {
    return JSON.parse(clean);
  } catch (e) {
    console.warn(`  JSON parse failed for "${(paper.title||"").substring(0,40)}"`);
    return null;
  }
}

// ============================================================
// WEEKLY DIGEST
// ============================================================
function runWeeklyDigest() {
  console.log("=== Weekly Digest ===");
  const ss      = getOrCreateSpreadsheet();
  const sheet   = getOrCreateSheet(ss);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) { console.log("No data."); return; }

  const data   = sheet.getRange(2, 1, lastRow - 1, COLUMNS.length).getValues();
  const now    = new Date();
  const cutoff = new Date(now); cutoff.setDate(cutoff.getDate() - 7);
  const idx    = name => COLUMNS.indexOf(name);

  const weeklyPapers = data
    .filter(row => new Date(row[idx("Date Added")]) >= cutoff)
    .map(row => ({
      relevanceTag:   row[idx("Relevance Tag")],
      relevanceScore: row[idx("Relevance Score")],
      title:          row[idx("Title")],
      authors:        row[idx("Authors")],
      year:           row[idx("Year")],
      venue:          row[idx("Venue / Journal")],
      abstract:       row[idx("Abstract")],
      citationCount:  row[idx("Citation Count")],
      pdfUrl:         row[idx("Open Access PDF")],
      doi:            row[idx("DOI / URL")],
      source:         row[idx("Source")],
      population:     row[idx("Population")],
      methods:        row[idx("Methods")],
      measures:       row[idx("Measures")],
      keyFindings:    row[idx("Key Findings")],
    }))
    .sort((a, b) => {
      const favA = CONFIG.FAVORITE_AUTHORS.some(fa => (a.authors || "").toLowerCase().includes(fa.toLowerCase())) ? 100 : 0;
      const favB = CONFIG.FAVORITE_AUTHORS.some(fa => (b.authors || "").toLowerCase().includes(fa.toLowerCase())) ? 100 : 0;
      return (b.relevanceScore + favB) - (a.relevanceScore + favA);
    })
    .slice(0, CONFIG.WEEKLY_TOP_N);

  console.log(`Weekly digest: ${weeklyPapers.length} papers`);
  sendWeeklyDigestEmail(weeklyPapers, ss.getUrl());
}

// ============================================================
// SEMANTIC SCHOLAR
// ============================================================
function searchSemanticScholar(query) {
  const fields = ["paperId","title","authors","year","venue","abstract","citationCount","externalIds","openAccessPdf","publicationDate"].join(",");
  return s2Fetch(`https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(query)}&fields=${fields}&limit=${CONFIG.MAX_RESULTS_PER_QUERY}`);
}

function fetchAuthorPapers(authorId) {
  const fields = ["paperId","title","authors","year","venue","abstract","citationCount","externalIds","openAccessPdf","publicationDate"].join(",");
  const raw = s2FetchRaw(`https://api.semanticscholar.org/graph/v1/author/${authorId}/papers?fields=${fields}&limit=10`);
  if (!raw) return [];
  return (JSON.parse(raw).data || []).filter(p => p.title && p.paperId);
}

function fetchRecommendations(seedPapers) {
  const fields = ["paperId","title","authors","year","venue","abstract","citationCount","externalIds","openAccessPdf","publicationDate"].join(",");
  const url = `https://api.semanticscholar.org/recommendations/v1/papers?fields=${fields}&limit=20`;
  const headers = { "Accept": "application/json", "Content-Type": "application/json" };
  const s2Key = PropertiesService.getScriptProperties().getProperty("S2_API_KEY");
  if (s2Key) headers["x-api-key"] = s2Key;
  const payload = { positivePaperIds: seedPapers.map(p => (typeof p === "string" ? p : p.id)).filter(Boolean), negativePaperIds: [] };
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) Utilities.sleep(3000 * attempt);
    const r = UrlFetchApp.fetch(url, { method: "POST", headers, payload: JSON.stringify(payload), muteHttpExceptions: true });
    if (r.getResponseCode() === 200) return (JSON.parse(r.getContentText()).recommendedPapers || []).filter(p => p.title && p.paperId);
    if (r.getResponseCode() !== 429) break;
  }
  throw new Error("Recommendations API failed");
}

function s2Fetch(url) {
  const raw = s2FetchRaw(url);
  if (!raw) return [];
  return (JSON.parse(raw).data || []).filter(p => p.title && p.paperId);
}

function s2FetchRaw(url) {
  const headers = { "Accept": "application/json" };
  const s2Key = PropertiesService.getScriptProperties().getProperty("S2_API_KEY");
  if (s2Key) headers["x-api-key"] = s2Key;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) Utilities.sleep(3000 * attempt);
    const r = UrlFetchApp.fetch(url, { method: "GET", headers, muteHttpExceptions: true });
    if (r.getResponseCode() === 200) return r.getContentText();
    if (r.getResponseCode() !== 429) break;
  }
  return null;
}

// ============================================================
// PSYARXIV
// ============================================================
function searchPsyArXiv(query) {
  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - CONFIG.PSYARXIV_LOOKBACK_DAYS);
  const url = `https://api.osf.io/v2/preprints/?filter[provider]=psyarxiv&filter[date_created][gte]=${cutoff.toISOString().split("T")[0]}&page[size]=30&sort=-date_created&embed=node`;
  const r = UrlFetchApp.fetch(url, { method: "GET", headers: { "Accept": "application/json" }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return [];
  const queryWords = query.toLowerCase().split(" ");
  return (JSON.parse(r.getContentText()).data || []).reduce((acc, item) => {
    try {
      const nodeAttrs  = item.embeds?.node?.data?.attributes || {};
      const title      = nodeAttrs.title || "";
      const abstract   = item.attributes?.description || nodeAttrs.description || "";
      const searchText = `${title} ${abstract} ${(item.attributes?.tags||[]).join(" ")}`.toLowerCase();
      if (queryWords.filter(w => w.length > 3 && searchText.includes(w)).length < 2) return acc;
      const doi = item.attributes?.doi || "";
      acc.push({
        paperId: `psyarxiv_${item.id}`, title: title || "(Untitled)", authors: [],
        year: item.attributes?.date_created ? new Date(item.attributes.date_created).getFullYear() : new Date().getFullYear(),
        venue: "PsyArXiv", abstract, citationCount: 0,
        openAccessPdf: { url: doi ? `https://doi.org/${doi}` : `https://osf.io/${item.id}` },
        publicationDate: (item.attributes?.date_created || "").split("T")[0] || null,
        externalIds: doi ? { DOI: doi } : {}
      });
    } catch(e) {}
    return acc;
  }, []);
}

// ============================================================
// ADD-IF-NEW
// ============================================================
function addIfNew(paper, seenIds, seenTitles, newPapers, meta) {
  if (!paper.title || !paper.paperId) return false;
  const norm = normalizeTitle(paper.title);
  if (seenIds.has(paper.paperId) || seenTitles.has(norm)) return false;
  if ((paper.year || 0) < CONFIG.MIN_YEAR) return false;
  seenIds.add(paper.paperId); seenTitles.add(norm);
  paper.source = meta.source || "S2 Keyword";
  paper.searchQuery = meta.query || "";
  if (!paperIsIncludable_(paper)) return false;   // hard inclusion gate: genAI term AND (MH | Dev | Field)
  paper.relevanceScore = scoreRelevance(paper);
  paper.relevanceTag   = tagRelevance(paper.relevanceScore);
  newPapers.push(paper);
  return true;
}

// ============================================================
// SCORING
// ============================================================
// ============================================================
// Relevance concept model (focused on
// generative AI x adolescent mental health / social development)
// ============================================================
const CONCEPTS = {
  GENAI: ["generative ai","genai","large language model","large language models","llm","llms","chatgpt","gpt-3","gpt-4","gpt-5","claude","gemini","conversational agent","conversational ai","chatbot","chat bot","ai companion","ai companions","companion chatbot","companion app","replika","character.ai","character ai","virtual agent","virtual friend","virtual companion","dialogue system","social chatbot","voice assistant","artificial intelligence"],
  PSYCH_MH: ["mental health","mental wellbeing","mental well-being","well-being","wellbeing","emotion regulation","emotion-regulation","emotional regulation","emotional support","loneliness","lonely","social connection","social isolation","depression","depressive","anxiety","anxious","psychological distress","distress","coping","self-disclosure","attachment","parasocial","bonding","social support","empathy","therapy","therapeutic","counseling","counselling","psychotherapy","suicide","self-harm","stress","affective","mood","emotional well-being"],
  DEVELOPMENT: ["adolescent","adolescence","adolescents","teen","teens","teenager","teenagers","youth","young people","young adult","young adults","child","children","childhood","developmental","student","students","pediatric","paediatric","school-age","emerging adult"],
  DISCIPLINE: ["psychology","psychological","psychiatry","psychiatric","developmental science","developmental psychology","social psychology","clinical psychology","cyberpsychology","human development"],
  CONSTRUCTS: ["parasocial","attachment","bonding","loneliness","social connection","emotion regulation","self-disclosure","social development","social skills","emotional support","intimacy","companionship","anthropomorphism","trust","relationship formation","perceived support"],
  HCI: ["human-computer interaction","human computer interaction","hci","user interface","user experience","usability","interaction design","user study","system design","prototype","affordance","interface design","ux design","cscw","computer-supported cooperative","input method","interaction technique"]
};

// Topic scope: GenAI x (mental health / development). Only that
// intersection can rank HIGH; AI-only or MH-only is capped lower,
// and HCI/technical work without a psych angle is demoted.
function scoreRelevance(paper) {
  var title = (paper.title || "").toLowerCase();
  var abs   = (paper.abstract || "").toLowerCase();
  var venue = (paper.venue || "").toLowerCase();
  var text  = title + " " + abs + " " + venue;
  var inTitle = function(t){ return title.indexOf(t) !== -1; };
  var inText  = function(t){ return text.indexOf(t) !== -1; };
  var anyIn   = function(arr, fn){ return arr.some(fn); };
  var countIn = function(arr, fn){ var n=0; for (var i=0;i<arr.length;i++){ if(fn(arr[i])) n++; } return n; };

  var score = 0;
  var hasAI    = anyIn(CONCEPTS.GENAI, inText);
  var hasMH    = anyIn(CONCEPTS.PSYCH_MH, inText);
  var hasDev   = anyIn(CONCEPTS.DEVELOPMENT, inText);
  var hasField = anyIn(CONCEPTS.DISCIPLINE, inText);
  var hciHits  = countIn(CONCEPTS.HCI, inText);

  // Venue quality (journal tiers)
  var venueScore = 0;
  for (var t = 0; t < JOURNAL_TIERS.length; t++) {
    var tier = JOURNAL_TIERS[t], matched = false;
    for (var vi = 0; vi < tier.venues.length; vi++) {
      if (venue.indexOf(tier.venues[vi].toLowerCase()) !== -1) { venueScore = tier.score; matched = true; break; }
    }
    if (matched) break;
  }
  score += venueScore;

  // Core topical relevance: generative AI x psychology/mental health
  if (hasAI && hasMH) score += 30;
  else if (hasAI)     score += 8;
  else if (hasMH)     score += 6;
  if (anyIn(CONCEPTS.GENAI, inTitle) && anyIn(CONCEPTS.PSYCH_MH, inTitle)) score += 12;

  // Population / developmental focus (adolescents, youth)
  if (hasDev) score += 12;
  if (anyIn(CONCEPTS.DEVELOPMENT, inTitle)) score += 6;

  // Disciplinary framing (psychology / psychiatry / dev science)
  if (hasField) score += 6;

  // Fine-grained constructs used by the relevance model
  score += Math.min(12, countIn(CONCEPTS.CONSTRUCTS, inText) * 3);

  // Citations (log-scaled, capped)
  var cites = paper.citationCount || 0;
  if (cites > 0) score += Math.min(15, Math.floor(Math.log10(cites + 1) * 8));

  // Recency
  var pubDate   = paper.publicationDate ? new Date(paper.publicationDate) : null;
  var daysSince = pubDate ? Math.floor((new Date() - pubDate) / 86400000) : null;
  if (daysSince !== null) {
    if      (daysSince <= 7)   score += 25;
    else if (daysSince <= 30)  score += 15;
    else if (daysSince <= 90)  score += 8;
    else if (daysSince <= 365) score += 3;
  } else {
    var y = paper.year || 0;
    if (y >= 2025) score += 10; else if (y === 2024) score += 7;
  }

  // Source bonuses
  if (paper.source && paper.source.indexOf("Author:") === 0) score += 6;
  if (paper.source === "Recommendation") score += 3;
  if (paper.openAccessPdf && paper.openAccessPdf.url) score += 2;

  // HCI / technical demotion (kept in results, never HIGH)
  var hciHeavy = hciHits >= 1 && !hasMH;
  if (hciHeavy) score -= 15;

  // Gate: HIGH requires genAI x (mental-health OR development)
  var coreRelevant = hasAI && (hasMH || hasDev);
  if (!hasAI) score = Math.min(score, 12);
  else if (!coreRelevant) score = Math.min(score, 29);
  if (hciHeavy)      score = Math.min(score, 29);

  if (score < 0) score = 0;
  return Math.round(score);
}

function tagRelevance(score) {
  if (score >= 55) return "HIGH";
  if (score >= 30) return "MEDIUM";
  return "BROAD";
}




function getRecencyLabel(publicationDate) {
  if (!publicationDate) return "";
  const days = Math.floor((new Date() - new Date(publicationDate)) / 86400000);
  if (days <= 7)  return `<span style="background:#d4edda;color:#155724;font-size:11px;padding:1px 6px;border-radius:10px;font-weight:bold;margin-left:6px;">New this week</span>`;
  if (days <= 30) return `<span style="background:#fff3cd;color:#856404;font-size:11px;padding:1px 6px;border-radius:10px;margin-left:6px;">This month</span>`;
  return "";
}

// ============================================================
// SHEET OPERATIONS
// ============================================================
function requiredProperty_(name) {
  const value = PropertiesService.getScriptProperties().getProperty(name);
  if (!value || !value.trim()) throw new Error("Set " + name + " in Script Properties.");
  return value.trim();
}

function getOrCreateSpreadsheet() {
  const id = requiredProperty_("SPREADSHEET_ID");
  return SpreadsheetApp.openById(id);
}

function getOrCreateSheet(ss) {
  let sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.SHEET_NAME);
    sheet.appendRow(COLUMNS);
    sheet.setFrozenRows(1);
    sheet.hideColumns(COLUMNS.indexOf("Paper ID") + 1);
  }
  return sheet;
}

function getExistingPaperIds(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  return sheet.getRange(2, COLUMNS.indexOf("Paper ID")+1, lastRow-1, 1).getValues().flat().filter(Boolean);
}

function getExistingTitles(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  return sheet.getRange(2, COLUMNS.indexOf("Title")+1, lastRow-1, 1).getValues().flat().filter(Boolean).map(normalizeTitle);
}

function normalizeTitle(title) {
  return (title||"").toLowerCase().replace(/[^a-z0-9]/g,"").substring(0,80);
}

function sheetLiteral_(value) {
  return typeof value === "string" && /^\s*[=+@-]/.test(value) ? "'" + value : value;
}

function sheetRows_(rows) {
  return rows.map(row => row.map(sheetLiteral_));
}

function escapeHtml_(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function externalLink_(value) {
  const url = String(value ?? "").trim();
  const authority = /^https?:\/\/([^/?#]+)/i.exec(url)?.[1];
  if (!authority || /[\s\x00-\x1f\x7f\\<>"']/.test(url)) return "";
  return /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::[0-9]+)?$/i.test(authority) ? url : "";
}

function appendPapersToSheet(sheet, papers) {
  const today = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, "yyyy-MM-dd");
  const rows = papers.map(p => {
    const authors = Array.isArray(p.authors) ? p.authors.map(a=>a.name||a).filter(Boolean).join("; ") : (p.authors||"");
    const doi = externalLink_(p.externalIds?.DOI ? `https://doi.org/${p.externalIds.DOI}` : (p.externalIds?.ArXiv ? `https://arxiv.org/abs/${p.externalIds.ArXiv}` : ""));
    return [
      today, p.relevanceTag, p.relevanceScore,
      p.title||"", authors, p.year||"", p.venue||"",
      (p.abstract||"").substring(0,1000),
      p._population  || "",
      p._methods     || "",
      p._measures    || "",
      p._keyFindings || "",
      p.citationCount||0, externalLink_(p.openAccessPdf?.url), doi,
      p.source||"", p.searchQuery||"", p.paperId||"",
      dashMergeTags_(dashClassify_(((p.title||"")+" "+(p.abstract||"")+" "+(p.venue||""))), p._forceTags).join(", ")
    ];
  });
  if (rows.length > 0) sheet.getRange(sheet.getLastRow()+1, 1, rows.length, COLUMNS.length).setValues(sheetRows_(rows));
  sortSheetByDateDesc_(sheet);
}

function applySheetFormatting(sheet, startRow) {
  try {
    const lastRow = sheet.getLastRow();
    if (lastRow < startRow) return;
    const tagCol    = COLUMNS.indexOf("Relevance Tag")+1;
    const tagValues = sheet.getRange(startRow, tagCol, lastRow-startRow+1, 1).getValues();
    for (let i = 0; i < tagValues.length; i++) {
      const cell = sheet.getRange(startRow+i, tagCol);
      switch (tagValues[i][0]) {
        case "HIGH":   cell.setBackground("#c6efce").setFontWeight("bold"); break;
        case "MEDIUM": cell.setBackground("#ffeb9c"); break;
        case "BROAD":  cell.setBackground("#f2f2f2"); break;
      }
    }
    sheet.autoResizeColumns(1, 8);
    sheet.setColumnWidth(COLUMNS.indexOf("Abstract")+1, 350);
    ["Population","Methods","Measures","Key Findings"].forEach(col => {
      sheet.getRange(startRow, COLUMNS.indexOf(col)+1, lastRow-startRow+1, 1).setWrap(true);
    });
  } catch (e) { console.warn("Formatting error:", e.message); }
}

// ============================================================
// EMAIL — paper card
// ============================================================

// ============================================================
// IN-EMAIL MENTOR RATING + OPEN LINKS  (added for digest v7)
// Rating clicks hit the web app (doGet action=rate) and update
// the sheet via the dashboard functions. Deploy with owner-only access.
// ============================================================
function webAppUrl_(){
  try { return ScriptApp.getService().getUrl() || ""; } catch (e) { return ""; }
}

function rateToken_(pid){
  var props = PropertiesService.getScriptProperties();
  var salt = props.getProperty('RATE_SALT');
  if (!salt) { salt = Utilities.getUuid(); props.setProperty('RATE_SALT', salt); }
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, String(pid) + '|' + salt);
  return raw.map(function(b){ return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function buildOpenLinks_(p, doi, pdfUrl){
  doi = externalLink_(doi);
  pdfUrl = externalLink_(pdfUrl);
  var scholar = 'https://scholar.google.com/scholar?q=' + encodeURIComponent(p.title || '');
  var parts = [];
  if (doi)    parts.push('<a href="' + escapeHtml_(doi) + '" style="color:#1a0dab;text-decoration:none;">DOI / URL</a>');
  if (pdfUrl) parts.push('<a href="' + escapeHtml_(pdfUrl) + '" style="color:#0b7030;text-decoration:none;">Open Access PDF</a>');
  parts.push('<a href="' + escapeHtml_(scholar) + '" style="color:#3949ab;text-decoration:none;">Google Scholar</a>');
  return '<div style="margin-top:10px;font-size:12px;color:#888;">Open:&nbsp; ' + parts.join(' &nbsp;&middot;&nbsp; ') + '</div>';
}

function buildRatingLinks_(p){
  var base = '';
  try { base = webAppUrl_(); } catch (e) {}
  var pid = p.paperId || '';
  if (!base || !pid) return '';
  var t = rateToken_(pid);
  function lnk(kind, label, color){
    var url = base + '?action=rate&kind=' + kind + '&pid=' + encodeURIComponent(pid) + '&t=' + t;
    return '<a href="' + escapeHtml_(url) + '" style="color:' + color + ';text-decoration:none;">' + label + '</a>';
  }
  var opts = [
    lnk('high','High relevance','#2d6a2d'),
    lnk('medium','Medium relevance','#7a6000'),
    lnk('low','Low relevance','#8a5a00'),
    lnk('broad','Broad','#666'),
    lnk('exemplar','★ Exemplar','#b8860b'),
    lnk('exclude','✖ Not relevant','#a33')
  ].join(' &nbsp;·&nbsp; ');
  return '<div style="margin-top:10px;font-size:12px;color:#888;">Rate:&nbsp; ' + opts + '</div>';
}

function buildResourceLinks_(sheetUrl){
  var dash = '';
  try { dash = webAppUrl_(); } catch (e) {}
  var parts = [];
  if (externalLink_(dash))     parts.push('<a href="' + escapeHtml_(dash) + '" style="color:#1a0dab;">Open the dashboard</a>');
  if (externalLink_(sheetUrl)) parts.push('<a href="' + escapeHtml_(sheetUrl) + '" style="color:#1a0dab;">Open the Google Sheet</a>');
  var pdfUrl = '';
  try { pdfUrl = getPdfFolder_().getUrl(); } catch (e) {}
  if (externalLink_(pdfUrl))   parts.push('<a href="' + escapeHtml_(pdfUrl) + '" style="color:#1a0dab;">Open the PDF folder</a>');
  return parts.join(' &nbsp;·&nbsp; ');
}

function handleRateAction_(e){
  var pr = (e && e.parameter) || {};
  var kind = pr.kind || '', pid = pr.pid || '', t = pr.t || '', confirm = pr.confirm || '';
  var MAP = {
    high:     {label:'High relevance',   act:function(){ return dashSetRelevance(pid,'HIGH'); }},
    medium:   {label:'Medium relevance', act:function(){ return dashSetRelevance(pid,'MEDIUM'); }},
    low:      {label:'Low relevance',    act:function(){ return dashSetRelevance(pid,'LOW'); }},
    broad:    {label:'Broad',            act:function(){ return dashSetRelevance(pid,'BROAD'); }},
    hci:      {label:'HCI',              act:function(){ return dashSetRelevance(pid,'HCI'); }},
    exemplar: {label:'Exemplar',         act:function(){ return dashToggleExemplar(pid, true); }},
    exclude:  {label:'Not relevant',     act:function(){ return dashArchive(pid); }}
  };
  function page(title, msg){
    return HtmlService.createHtmlOutput('<div style="font-family:Georgia,serif;max-width:520px;margin:48px auto;color:#1a1a1a;"><h2 style="border-bottom:2px solid #333;padding-bottom:8px;">GenAI Literature</h2>' + msg + '</div>').setTitle(title);
  }
  var k = MAP[kind];
  if (!k) return page('Rating', '<p>Unknown rating action.</p>');
  if (rateToken_(pid) !== t) return page('Rating', '<p>This rating link is invalid or expired.</p>');
  if (confirm !== '1') {
    var base = ''; try { base = webAppUrl_(); } catch (e2) {}
    var url = base + '?action=rate&kind=' + encodeURIComponent(kind) + '&pid=' + encodeURIComponent(pid) + '&t=' + t + '&confirm=1';
    return page('Confirm rating',
      '<p style="font-size:15px;">Mark this paper as <b>' + k.label + '</b>?</p>'
      + '<p><a href="' + escapeHtml_(url) + '" style="display:inline-block;margin-top:10px;padding:9px 18px;background:#2d6a2d;color:#fff;border-radius:6px;text-decoration:none;">Confirm: ' + k.label + '</a></p>'
      + '<p style="font-size:12px;color:#888;margin-top:14px;">If you did not mean to click this, just close this tab. Nothing has changed.</p>');
  }
  var res;
  try { res = k.act(); } catch (err) { return page('Rating', '<p>Could not apply rating: ' + (err && err.message ? err.message : String(err)) + '</p>'); }
  if (res && res.ok === false) return page('Rating', '<p>' + (res.error || 'Could not apply rating.') + '</p>');
  return page('Rating saved', '<p style="font-size:15px;">Saved: this paper is now marked <b>' + k.label + '</b>.</p><p style="font-size:12px;color:#888;">You can close this tab.</p>');
}


function buildPaperCard(p, showExtracted) {
  const authorArr   = typeof p.authors === "string" ? p.authors.split(";").map(s=>s.trim()) : (p.authors||[]).map(a=>a.name||a);
  const authors     = authorArr.filter(Boolean).join(", ");
  const moreAuthors = "";
  const doi = externalLink_(p.externalIds?.DOI ? `https://doi.org/${p.externalIds.DOI}` : (p.externalIds?.ArXiv ? `https://arxiv.org/abs/${p.externalIds.ArXiv}` : p.doi||null));
  const pdfUrl      = p.openAccessPdf?.url || p.pdfUrl || null;
  const recency     = getRecencyLabel(p.publicationDate);
  const sourceLabel = p.source && p.source !== "S2 Keyword"
    ? `<span style="background:#e8eaf6;color:#3949ab;font-size:11px;padding:1px 5px;border-radius:8px;margin-left:6px;">${escapeHtml_(p.source)}</span>` : "";

  const pop  = p._population  || p.population  || "";
  const meth = p._methods     || p.methods      || "";
  const meas = p._measures    || p.measures     || "";
  const find = p._keyFindings || p.keyFindings  || "";
  const hasExtracted = showExtracted && (pop || meth || meas || find);

  const extractedBlock = hasExtracted ? `
    <table style="width:100%;border-collapse:collapse;margin-top:10px;font-size:12px;line-height:1.5;">
      ${pop  ? `<tr><td style="color:#555;font-weight:bold;width:108px;padding:3px 8px 3px 0;vertical-align:top;white-space:nowrap;">Population</td><td style="color:#222;">${escapeHtml_(pop)}</td></tr>` : ""}
      ${meth ? `<tr><td style="color:#555;font-weight:bold;padding:3px 8px 3px 0;vertical-align:top;white-space:nowrap;">Methods</td><td style="color:#222;">${escapeHtml_(meth)}</td></tr>` : ""}
      ${meas ? `<tr><td style="color:#555;font-weight:bold;padding:3px 8px 3px 0;vertical-align:top;white-space:nowrap;">Measures</td><td style="color:#222;">${escapeHtml_(meas)}</td></tr>` : ""}
      ${find ? `<tr><td style="color:#555;font-weight:bold;padding:3px 8px 3px 0;vertical-align:top;white-space:nowrap;">Key Findings</td><td style="color:#222;">${escapeHtml_(find)}</td></tr>` : ""}
    </table>` : `<div style="font-size:13px;color:#333;line-height:1.5;">${escapeHtml_((p.abstract||"No abstract.").substring(0,350))}${(p.abstract||"").length>350?"…":""}</div>`;

  return `
    <div style="background:#f9f9f9;border-left:3px solid #ccc;padding:14px;margin-bottom:14px;border-radius:4px;">
      <div style="font-weight:bold;font-size:15px;margin-bottom:4px;">
        ${doi ? `<a href="${escapeHtml_(doi)}" style="color:#1a0dab;text-decoration:none;">${escapeHtml_(p.title)}</a>` : escapeHtml_(p.title)}
      </div>
      <div style="font-size:12px;color:#555;margin-bottom:6px;">
        ${escapeHtml_(authors)}${moreAuthors} · ${escapeHtml_(p.venue||"Venue unknown")} · ${escapeHtml_(p.year||"?")} · ${escapeHtml_(p.citationCount||0)} citations${recency}${sourceLabel}
      </div>
      ${extractedBlock}
      ${buildOpenLinks_(p, doi, pdfUrl)}
      ${buildRatingLinks_(p)}
    </div>`;
}

// ============================================================
// EMAIL — daily
// ============================================================
// ============================================================
// TOP 3 TO READ TODAY — email section only, not stored in sheet
// ============================================================
// Picks the top 3 papers by score and uses Claude to write a
// single precise sentence explaining why each is worth reading
// today, grounded only in the abstract and extracted data.
// ============================================================
function buildTop3Section(papers) {
  if (!papers.length) return "";

  const top3 = papers
    .slice() // don't mutate sort order
    .sort((a, b) => b.relevanceScore - a.relevanceScore)
    .slice(0, 3);

  const apiKey = PropertiesService.getScriptProperties().getProperty("ANTHROPIC_API_KEY");

  let html = `
    <div style="background:#f0f4ff;border:2px solid #3949ab;border-radius:6px;padding:18px;margin-bottom:28px;">
      <h3 style="color:#1a237e;margin:0 0 14px 0;font-size:16px;">Top 3 to Read Today</h3>`;

  top3.forEach((p, i) => {
    const doi = externalLink_(p.externalIds?.DOI
      ? `https://doi.org/${p.externalIds.DOI}`
      : (p.externalIds?.ArXiv ? `https://arxiv.org/abs/${p.externalIds.ArXiv}` : null));

    // Build context for Claude
    const ex       = p.extracted || {};
    const context  = [
      p.abstract ? `Abstract: ${p.abstract.substring(0, 600)}` : "",
      ex.population   ? `Population: ${ex.population}`   : "",
      ex.key_findings ? `Key findings: ${ex.key_findings}` : ""
    ].filter(Boolean).join("\n");

    let rationale = "";

    if (apiKey && context.length > 50) {
      try {
        const prompt = `You are a research assistant for a clinical psychology PhD student studying generative AI, adolescent mental health, and social behavior.

Given this paper, write exactly ONE sentence (max 30 words) explaining specifically why this paper is worth reading today. Ground your sentence only in what is stated below. Be precise and direct — no filler phrases like "this paper examines" or "this study explores".

Title: ${p.title}
${context}`;

        const response = UrlFetchApp.fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01"
          },
          payload: JSON.stringify({
            model: "claude-haiku-4-5-20251001",
            max_tokens: 80,
            messages: [{ role: "user", content: prompt }]
          }),
          muteHttpExceptions: true
        });

        if (response.getResponseCode() === 200) {
          const data = JSON.parse(response.getContentText());
          rationale  = (data.content || []).find(b => b.type === "text")?.text?.trim() || "";
        }
        Utilities.sleep(200);
      } catch(e) {
        console.warn(`Top 3 rationale error: ${e.message}`);
      }
    }

    // Fallback: derive rationale from score signals without Claude
    if (!rationale) {
      const signals = [];
      if (p.relevanceTag === "HIGH") signals.push("high relevance score");
      if (p.venue) signals.push(`published in ${p.venue}`);
      if (p.publicationDate) {
        const days = Math.floor((new Date() - new Date(p.publicationDate)) / 86400000);
        if (days <= 7)  signals.push("published this week");
        else if (days <= 30) signals.push("published this month");
      }
      if (p.source?.startsWith("Author:")) signals.push(`from tracked author ${p.source.replace("Author: ","")}`);
      rationale = signals.length ? signals.join("; ") + "." : "Top-ranked paper today.";
    }

    const authors = Array.isArray(p.authors)
      ? p.authors.slice(0, 2).map(a => a.name || a).join(", ") + ((p.authors.length > 2) ? " et al." : "")
      : (p.authors || "").split(";").slice(0, 2).join(",").trim();

    html += `
      <div style="margin-bottom:${i < 2 ? "14px" : "0"};padding-bottom:${i < 2 ? "14px" : "0"};${i < 2 ? "border-bottom:1px solid #c5cae9;" : ""}">
        <div style="font-size:14px;font-weight:bold;margin-bottom:3px;">
          ${i+1}. ${doi ? `<a href="${escapeHtml_(doi)}" style="color:#1a0dab;text-decoration:none;">${escapeHtml_(p.title)}</a>` : escapeHtml_(p.title)}
        </div>
        <div style="font-size:11px;color:#666;margin-bottom:5px;">
          ${escapeHtml_(authors)} · ${escapeHtml_(p.venue || "Preprint")} · ${escapeHtml_(p.year || "")}
        </div>
        <div style="font-size:13px;color:#1a237e;font-style:italic;line-height:1.5;">
          ${escapeHtml_(rationale)}
        </div>
      </div>`;
  });

  html += `</div>`;
  return html;
}

function sendDailyDigest(papers, sheetUrl) {
  papers = (papers || []).filter(function(p){ return p.relevanceTag !== "BROAD" || paperHasAI_(p); });
  const today          = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, "MMM d, yyyy");
  const highCount      = papers.filter(p => p.relevanceTag === "HIGH").length;
  const thisWeekCount  = papers.filter(p => p.publicationDate && Math.floor((new Date()-new Date(p.publicationDate))/86400000) <= 7).length;
  const extractedCount = papers.filter(p => p._keyFindings).length;

  const subject = papers.length > 0
    ? `${papers.length} new GenAI+MH papers — ${today} (${highCount} high${thisWeekCount > 0 ? `, ${thisWeekCount} this week` : ""})`
    : `GenAI Literature Monitor — ${today} — No new papers`;

  let html = `<div style="font-family:Georgia,serif;width:100%;max-width:1200px;margin:0 auto;color:#1a1a1a;">
    <h2 style="border-bottom:2px solid #333;padding-bottom:8px;">GenAI x Mental Health · Daily Digest</h2>
    <p style="color:#666;font-size:13px;">${today} · ${papers.length} new papers${extractedCount > 0 ? ` · ${extractedCount} auto-annotated` : ""}</p>`;

  if (!papers.length) {
    html += `<p style="color:#666;">No new papers today.</p>`;
  } else {
    html += buildTop3Section(papers);
    for (const s of [
      { tag:"HIGH",   label:"High Relevance",   color:"#2d6a2d" },
      { tag:"MEDIUM", label:"Medium Relevance",  color:"#7a6000" },
      { tag:"BROAD",  label:"Broad Results",     color:"#555"    }
    ]) {
      const sp = papers.filter(p => p.relevanceTag === s.tag);
      if (!sp.length) continue;
      html += `<h3 style="color:${s.color};margin-top:28px;margin-bottom:12px;border-left:4px solid ${s.color};padding-left:10px;">${s.label} (${sp.length})</h3>`;
      sp.forEach(p => html += buildPaperCard(p, CONFIG.CLAUDE_EXTRACT_TIERS.includes(p.relevanceTag)));
    }
  }

  html += `<hr style="margin-top:30px;border:none;border-top:1px solid #ddd;">
    <p style="font-size:12px;color:#888;">
      ${buildResourceLinks_(sheetUrl)}<br>
      Sources: S2 keywords · author tracking · recommendations · PsyArXiv<br>
      HIGH + MEDIUM papers auto-annotated via LLM with Population, Methods, Measures, Key Findings.
    </p></div>`;

  sendDigestToRecipients_("daily", subject, html);
  console.log(`Daily email sent: "${subject}"`);
}

// ============================================================
// EMAIL — weekly
// ============================================================
function sendWeeklyDigestEmail(papers, sheetUrl) {
  papers = (papers || []).filter(function(p){ return p.relevanceTag !== "BROAD" || paperHasAI_(p); });
  const today   = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, "MMM d, yyyy");
  const subject = `Weekly Best Of — GenAI+MH — ${today} (top ${papers.length})`;

  let html = `<div style="font-family:Georgia,serif;width:100%;max-width:1200px;margin:0 auto;color:#1a1a1a;">
    <h2 style="border-bottom:2px solid #333;padding-bottom:8px;">GenAI x Mental Health · Weekly Best Of</h2>
    <p style="color:#666;font-size:13px;">${today} · Top ${papers.length} papers from the past 7 days</p>`;

  if (!papers.length) {
    html += `<p style="color:#666;">No papers this week.</p>`;
  } else {
    papers.forEach((p, i) => {
      html += `<p style="font-size:11px;color:#999;margin:20px 0 2px;">#${i+1} · Score: ${escapeHtml_(p.relevanceScore)} · ${escapeHtml_(p.relevanceTag)}</p>`;
      html += buildPaperCard(p, true);
    });
  }

  html += `<hr style="margin-top:30px;border:none;border-top:1px solid #ddd;">
    <p style="font-size:12px;color:#888;">
      ${buildResourceLinks_(sheetUrl)}<br>
      Re-ranks all papers added to your sheet this week. Daily emails continue as normal.
    </p></div>`;

  sendDigestToRecipients_("weekly", subject, html);
  console.log(`Weekly email sent: "${subject}"`);
}

// ============================================================
// TRIGGERS
// ============================================================
function setupTriggers() {
  requiredProperty_("SPREADSHEET_ID");
  requiredProperty_("DIGEST_EMAIL");
  for (const t of ScriptApp.getProjectTriggers()) {
    if (["runDailyLiteratureSearch","runWeeklyDigest"].includes(t.getHandlerFunction())) ScriptApp.deleteTrigger(t);
  }
  ScriptApp.newTrigger("runDailyLiteratureSearch").timeBased().atHour(CONFIG.TRIGGER_HOUR).everyDays(1).inTimezone(CONFIG.TIMEZONE).create();
  ScriptApp.newTrigger("runWeeklyDigest").timeBased().onWeekDay(ScriptApp.WeekDay.SATURDAY).atHour(CONFIG.TRIGGER_HOUR).inTimezone(CONFIG.TIMEZONE).create();
  console.log(`Triggers set: daily + Saturday at ${CONFIG.TRIGGER_HOUR}:00 ${CONFIG.TIMEZONE}`);
}

// ============================================================
// CALIBRATION
// ============================================================
function logScoreDistribution() {
  const sheet   = getOrCreateSheet(getOrCreateSpreadsheet());
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) { console.log("No data yet."); return; }
  const scores = sheet.getRange(2, COLUMNS.indexOf("Relevance Score")+1, lastRow-1, 1).getValues().flat().map(Number).filter(s=>s>0).sort((a,b)=>a-b);
  const pct    = p => scores[Math.floor(p/100*scores.length)]||0;
  console.log(`Score Distribution (n=${scores.length}): Min=${scores[0]} Max=${scores[scores.length-1]}`);
  console.log(`P25=${pct(25)}  P50=${pct(50)}  P75=${pct(75)}  P90=${pct(90)}`);
  console.log(`Current: HIGH>=50, MEDIUM>=25  |  Suggested: HIGH>=P75(${pct(75)}), MEDIUM>=P50(${pct(50)})`);
  const tags = sheet.getRange(2, COLUMNS.indexOf("Relevance Tag")+1, lastRow-1, 1).getValues().flat();
  console.log(`Tag counts — HIGH:${tags.filter(t=>t==="HIGH").length} MEDIUM:${tags.filter(t=>t==="MEDIUM").length} BROAD:${tags.filter(t=>t==="BROAD").length}`);
}

// ============================================================
// TEST UTILITIES
// ============================================================
function testRunNow()       { runDailyLiteratureSearch(); }
function testWeeklyDigest() { runWeeklyDigest(); }

// Confirm both API keys are stored correctly before first run
function testAPIKeys() {
  const props   = PropertiesService.getScriptProperties().getProperties();
  const hasS2   = !!props["S2_API_KEY"];
  const hasAnth = !!props["ANTHROPIC_API_KEY"];
  console.log(`S2_API_KEY:         ${hasS2   ? "✅ Found" : "❌ Missing — add in Project Settings → Script Properties"}`);
  console.log(`ANTHROPIC_API_KEY:  ${hasAnth ? "✅ Found" : "❌ Missing — add in Project Settings → Script Properties"}`);
}

// Test Claude extraction on a synthetic abstract
function testClaudeExtraction() {
  const mockPaper = {
    title: "Effects of AI Chatbot Use on Loneliness and Social Connection in Adolescents: A Randomized Controlled Trial",
    venue: "Journal of Adolescent Health",
    year: 2025,
    relevanceTag: "HIGH",
    abstract: "Background: AI chatbots are increasingly used by adolescents for social and emotional support. Methods: We conducted a 6-week RCT with 312 adolescents aged 13-17 (M=15.1, SD=1.3; 54% female) randomized to daily AI chatbot interaction (n=156) or waitlist control (n=156). Primary outcomes were the UCLA Loneliness Scale and Social Connectedness Scale, assessed at baseline, 3 weeks, and 6 weeks. Results: Chatbot users showed significant reductions in loneliness (d=0.38, 95% CI [0.19, 0.57], p<.001) relative to controls. Social connectedness did not differ between groups (d=0.08, p=.41). Effects were larger for adolescents with elevated baseline loneliness (interaction beta=0.21, p=.02)."
  };

  console.log("Testing Claude extraction...");
  extractTableDataWithClaude([mockPaper]);
  const ex = { population: mockPaper._population, methods: mockPaper._methods, measures: mockPaper._measures, key_findings: mockPaper._keyFindings };
  console.log("Population:   ", ex.population);
  console.log("Methods:      ", ex.methods);
  console.log("Measures:     ", ex.measures);
  console.log("Key Findings: ", ex.key_findings);
}

// Test Top 3 rationale generation on synthetic papers
function testTop3() {
  const mockPapers = [
    {
      title: "AI Companion Use and Loneliness in Adolescents: A 12-Week Longitudinal Study",
      venue: "Journal of Adolescent Health", year: 2025, relevanceTag: "HIGH", relevanceScore: 85,
      abstract: "Longitudinal study (N=412, ages 13-17) found AI companion use predicted increased loneliness at 12 weeks (β=0.23, p<.001), moderated by social anxiety.",
      extracted: { population: "412 adolescents aged 13-17", key_findings: "AI companion use predicted loneliness increase (β=0.23, p<.001)" },
      externalIds: {}, publicationDate: new Date().toISOString().split("T")[0]
    },
    {
      title: "LLM Chatbots and Emotion Regulation: A Randomized Trial",
      venue: "JMIR Mental Health", year: 2025, relevanceTag: "HIGH", relevanceScore: 72,
      abstract: "RCT (N=200 adults) testing CBT-based chatbot vs. control for emotion regulation. Chatbot group showed significant improvement on DERS (d=0.41).",
      extracted: { population: "200 adults", key_findings: "Chatbot improved emotion regulation (d=0.41)" },
      externalIds: {}, publicationDate: new Date().toISOString().split("T")[0]
    },
    {
      title: "Parasocial Bonds with Generative AI: Scale Development and Validation",
      venue: "Computers in Human Behavior", year: 2024, relevanceTag: "MEDIUM", relevanceScore: 61,
      abstract: "Developed and validated a 12-item Parasocial AI Bond Scale (PABS) across 3 studies (total N=1,204). Confirmed 3-factor structure.",
      extracted: { population: "1,204 adults across 3 studies", key_findings: "Validated 12-item PABS with 3-factor structure" },
      externalIds: {}, publicationDate: null
    }
  ];
  console.log("Testing Top 3 section...");
  const html = buildTop3Section(mockPapers);
  console.log("HTML generated, length:", html.length, "chars");
  console.log("✅ Top 3 test complete — check email output manually if needed");
}

// ============================================================
// LITERATURE DASHBOARD — Web App
// Deploy:  Deploy > New deployment > Web app
//          Execute as: Me   |   Who has access: Only myself
// Then open the Web App URL (bookmark it).
// ============================================================
const DASH = {
  SUBJECTS: [
    { key: "HCI", terms: ["human-computer interaction","human computer interaction","chi conference","acm chi","chi '","chi extended abstracts","conference on human factors in computing"," cscw","computer-supported cooperative work","computer supported cooperative work"," uist","user interface software and technology","ubicomp","ubiquitous computing","interactive, mobile, wearable"," imwut","designing interactive systems","intelligent user interfaces","tangible, embedded","human-robot interaction","human robot interaction","nordichi","mobilehci","transactions on computer-human interaction","engineering interactive computing","acm on human-computer interaction","advanced visual interfaces","usability","user experience","interaction design","user interface","user study"] },
    { key: "Emotion regulation", terms: ["emotion regulation","emotional regulation","affect regulation","emotion-regulation","reappraisal","distress tolerance","mood regulation","regulate emotion","emotion management","co-regulation"] },
    { key: "Mental health", terms: ["mental health","depression","depressive","anxiety","anxious","well-being","wellbeing","psychological distress","psychiatric","psychopathology","psychotherapy"," therapy","therapeutic","suicid","self-harm","self harm","stress","disorder","symptom","counseling","counselling","clinical","ptsd","trauma"] },
    { key: "Social", terms: ["loneliness","lonely","social connection","social isolation","companion","companionship","virtual friend","virtual friendship","parasocial","attachment","bonding","intimacy","belonging","social support","anthropomorphism","romantic","relationship formation","emotional connection","perceived support"] },
    { key: "Adolescents", terms: ["adolescent","adolescence","adolescents","teen","teens","teenager","teenagers","youth","young people","teenage","high school","middle school","secondary school","juvenile"] },
    { key: "Development", terms: ["adolescent","adolescence","teen","teenager","youth","child ","children","childhood","developmental","development","student","young people","young adult","school","pediatric","paediatric","emerging adult"] },
    { key: "Psychoeducation", terms: ["psychoeducation","psychoeducational","mental health literacy","health literacy","skills training","self-help","self help","coaching","educational intervention","awareness","informational support","teach"] }
  ]
};

function doGet(e) {
  const viewer = normEmail_(Session.getActiveUser().getEmail());
  const owner = normEmail_(Session.getEffectiveUser().getEmail());
  if (!viewer || viewer !== owner) {
    return HtmlService.createHtmlOutput("This dashboard is restricted to the deployment owner.");
  }
  const action = e && e.parameter && e.parameter.action;
  if (action === "unsub" || action === "sub") return handleSubAction_(e);
  if (action === "rate") return handleRateAction_(e);
  return HtmlService.createHtmlOutputFromFile("Dashboard")
    .setTitle("GenAI Literature Dashboard")
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

function dashClassify_(text) {
  text = (" " + (text || "") + " ").toLowerCase();
  var out = [];
  for (var i = 0; i < DASH.SUBJECTS.length; i++) {
    var s = DASH.SUBJECTS[i];
    for (var j = 0; j < s.terms.length; j++) {
      if (text.indexOf(s.terms[j]) !== -1) { out.push(s.key); break; }
    }
  }
  return out;
}

// Column indices (0-based) mirror COLUMNS A..R
function dashGetData() {
  var ss = getOrCreateSpreadsheet();
  var sheet = getOrCreateSheet(ss);
  var last = sheet.getLastRow();
  if (last < 2) return { papers: [], subjects: DASH.SUBJECTS.map(function(s){return s.key;}), allTags: DASH.SUBJECTS.map(function(s){return s.key;}).concat(dashGetCustomTags_()), generated: new Date().toString(), sheetBase: dashSheetBase_() };
  var _t0 = Date.now();
  var values = sheet.getRange(1, 1, last, COLUMNS.length).getValues();
  var _t1 = Date.now();
  var exemplars = dashGetExemplarIds_();
  var overridden = dashGetOverriddenIds_();
  var tagOverridden = dashGetTagOverriddenIds_();
  var READIDX = dashReadIndex_();
  var PUBIDX = dashPubIndex_();
  var _t2 = Date.now();
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var v = values[r];
    var title = v[3];
    if (!title) continue;
    var paperId = String(v[17] || "");
    rows.push({
      paperId: paperId,
      dateAdded: fmtDateAdded_(v[0]), row: r + 1,
      tag: v[1] || "", score: Number(v[2]) || 0,
      title: title, authors: v[4] || "", year: v[5] || "",
      venue: v[6] || "", abstract: "",
      population: v[8] || "", methods: v[9] || "", measures: v[10] || "", keyFindings: v[11] || "",
      citations: Number(v[12]) || 0, oaPdf: v[13] || "", doi: v[14] || "",
      source: v[15] || "", query: v[16] || "",
      sourceLabel: dashSourceLabel_(v[15], v[16]),
      read: READIDX[paperId] === 1,
      pubDate: PUBIDX[paperId] || (v[5] ? String(v[5]) : ""),
      subjects: String(v[18] || "").split(", ").filter(Boolean),
      exemplar: exemplars.indexOf(paperId) !== -1,
      tagsManual: tagOverridden.indexOf(paperId) !== -1,
      overridden: overridden.indexOf(paperId) !== -1
    });
  }
  Logger.log('dashGetData ms: sheetRead=' + (_t1-_t0) + ' props=' + (_t2-_t1) + ' loop=' + (Date.now()-_t2) + ' rows=' + (values.length-1));
  return { papers: rows, subjects: DASH.SUBJECTS.map(function(s){return s.key;}), allTags: DASH.SUBJECTS.map(function(s){return s.key;}).concat(dashGetCustomTags_()), generated: new Date().toString(), sheetBase: dashSheetBase_() };
}

function dashFindRowByPaperId_(sheet, paperId) {
  var last = sheet.getLastRow();
  if (last < 2) return -1;
  var col = sheet.getRange(1, 18, last, 1).getValues(); // column R = Paper ID
  for (var i = 1; i < col.length; i++) {
    if (String(col[i][0]) === String(paperId)) return i + 1;
  }
  return -1;
}

function dashArchive(paperId) {
  var ss = getOrCreateSpreadsheet();
  var sheet = getOrCreateSheet(ss);
  var row = dashFindRowByPaperId_(sheet, paperId);
  if (row < 0) return { ok: false, error: "Paper not found (may already be archived)." };
  var rowVals = sheet.getRange(row, 1, 1, sheet.getLastColumn()).getValues()[0];

  var ex = ss.getSheetByName("Excluded");
  if (!ex) {
    ex = ss.insertSheet("Excluded");
    ex.appendRow(COLUMNS.concat(["Excluded On"]));
    ex.hideSheet();
  }
  ex.appendRow(rowVals.concat([new Date()]).map(sheetLiteral_));

  // negative signals so it never comes back and similar work is down-ranked
  dashAddExcluded_(paperId, rowVals[3]);
  sheet.deleteRow(row);
  return { ok: true };
}

function dashToggleExemplar(paperId, on) {
  var ids = dashGetExemplarIds_();
  var idx = ids.indexOf(paperId);
  if (on && idx === -1) ids.push(paperId);
  if (!on && idx !== -1) ids.splice(idx, 1);
  PropertiesService.getScriptProperties().setProperty("EXEMPLAR_IDS", JSON.stringify(ids));
  return { ok: true, exemplar: !!on };
}

function dashGetExemplarIds_() {
  var raw = PropertiesService.getScriptProperties().getProperty("EXEMPLAR_IDS");
  try { return raw ? JSON.parse(raw) : []; } catch (e) { return []; }
}

function dashAddExcluded_(paperId, title) {
  var props = PropertiesService.getScriptProperties();
  function push(key, val, cap) {
    var raw = props.getProperty(key); var arr;
    try { arr = raw ? JSON.parse(raw) : []; } catch (e) { arr = []; }
    if (val && arr.indexOf(val) === -1) arr.push(val);
    if (arr.length > cap) arr = arr.slice(arr.length - cap);
    props.setProperty(key, JSON.stringify(arr));
  }
  push("EXCLUDED_IDS", String(paperId), 2000);
  push("EXCLUDED_TITLES", normalizeTitle(title), 2000);
}

function dashGetExcludedIds_() {
  var raw = PropertiesService.getScriptProperties().getProperty("EXCLUDED_IDS");
  try { return raw ? JSON.parse(raw) : []; } catch (e) { return []; }
}

function dashGetExcludedTitles_() {
  var raw = PropertiesService.getScriptProperties().getProperty("EXCLUDED_TITLES");
  try { return raw ? JSON.parse(raw) : []; } catch (e) { return []; }
}


function dashGetOverriddenIds_() {
  var raw = PropertiesService.getScriptProperties().getProperty("OVERRIDDEN_IDS");
  try { return raw ? JSON.parse(raw) : []; } catch (e) { return []; }
}

function dashSetRelevance(paperId, tag) {
  if (["HIGH","MEDIUM","LOW","BROAD","HCI"].indexOf(tag) === -1) return { ok:false, error:"Invalid tag" };
  var ss = getOrCreateSpreadsheet(), sheet = getOrCreateSheet(ss);
  var row = dashFindRowByPaperId_(sheet, paperId);
  if (row < 0) return { ok:false, error:"Paper not found." };
  sheet.getRange(row, 2).setValue(tag);
  var props = PropertiesService.getScriptProperties();
  var ids = dashGetOverriddenIds_();
  if (ids.indexOf(String(paperId)) === -1) ids.push(String(paperId));
  props.setProperty("OVERRIDDEN_IDS", JSON.stringify(ids));
  return { ok:true, tag:tag };
}

function dashRescoreAll() {
  var ss = getOrCreateSpreadsheet(), sheet = getOrCreateSheet(ss);
  var last = sheet.getLastRow();
  if (last < 2) return { ok:true, updated:0, high:0, total:0 };
  var rng = sheet.getRange(1, 1, last, COLUMNS.length);
  var v = rng.getValues();
  var overridden = dashGetOverriddenIds_();
  var high = 0, upd = 0;
  for (var r = 1; r < v.length; r++) {
    var row = v[r];
    if (!row[3]) continue;
    var pid = String(row[17] || "");
    if (overridden.indexOf(pid) !== -1) { if (row[1] === "HIGH") high++; continue; }
    var paper = {
      title: row[3], abstract: row[7], venue: row[6],
      citationCount: Number(row[12]) || 0, year: Number(row[5]) || 0,
      source: row[15], openAccessPdf: row[13] ? { url: row[13] } : null, publicationDate: null
    };
    var score = scoreRelevance(paper);
    var tag = tagRelevance(score);
    row[1] = tag; row[2] = score; upd++;
    if (tag === "HIGH") high++;
  }
  rng.setValues(sheetRows_(v));
  return { ok:true, updated:upd, high:high, total:v.length - 1 };
}


function dashNormalizeSources() {
  var ss = getOrCreateSpreadsheet(), sheet = getOrCreateSheet(ss);
  var last = sheet.getLastRow();
  if (last < 2) return { ok:true, changed:0 };
  var rng = sheet.getRange(1, 16, last, 1); // column P = Source
  var v = rng.getValues();
  var keep = { "S2 Keyword":1, "PsyArXiv":1, "Recommendation":1, "OpenAlex":1, "PubMed":1 };
  var changed = 0;
  for (var r = 1; r < v.length; r++) {
    var s = String(v[r][0] || "");
    if (!s) continue;
    if (keep[s] || s.indexOf("Author:") === 0) continue;
    v[r][0] = "S2 Keyword";
    changed++;
  }
  rng.setValues(sheetRows_(v));
  return { ok:true, changed:changed };
}



// ============================================================
// Manual add + extraction backfill (dashboard)
// ============================================================
function dashAddPaper(query) {
  query = String(query || "").trim();
  if (!query) return { ok:false, error:"Nothing entered." };
  var fields = ["paperId","title","authors","year","venue","abstract","citationCount","externalIds","openAccessPdf","publicationDate"].join(",");
  var base = "https://api.semanticscholar.org/graph/v1/paper/";
  var paper = null, lookup = null;
  var doiMatch = query.match(/10\.\d{4,9}\/[^\s"'<>]+/);
  var arxivMatch = query.match(/arxiv\.org\/abs\/([^\s?]+)/i) || query.match(/arxiv:\s*([0-9.]+)/i);
  var s2Match = query.match(/([0-9a-f]{40})/i);
  if (s2Match && /semanticscholar\.org/i.test(query)) lookup = s2Match[1];
  else if (doiMatch) lookup = "DOI:" + doiMatch[0].replace(/[.,);]+$/, "");
  else if (arxivMatch) lookup = "arXiv:" + arxivMatch[1];
  else if (s2Match) lookup = s2Match[1];
  try {
    if (lookup) {
      var raw = s2FetchRaw(base + encodeURIComponent(lookup) + "?fields=" + fields);
      if (raw) { var obj = JSON.parse(raw); if (obj && obj.paperId) paper = obj; }
    }
    if (!paper) {
      var results = searchSemanticScholar(query);
      if (results && results.length) paper = results[0];
    }
  } catch (e) { return { ok:false, error:"Lookup failed: " + e.message }; }
  if (!paper || !paper.title) return { ok:false, error:"Could not find that paper. Try a DOI, an arXiv or Semantic Scholar link, or the exact title." };

  var ss = getOrCreateSpreadsheet(), sheet = getOrCreateSheet(ss);
  var ids = getExistingPaperIds(sheet), titles = getExistingTitles(sheet);
  if (ids.indexOf(paper.paperId) !== -1 || titles.indexOf(normalizeTitle(paper.title)) !== -1) {
    return { ok:false, dup:true, error:"Already in your library: " + paper.title };
  }
  paper.source = "Manual";
  paper.searchQuery = "manual add";
  paper.relevanceScore = scoreRelevance(paper);
  paper.relevanceTag = tagRelevance(paper.relevanceScore);
  var tiers = CONFIG.CLAUDE_EXTRACT_TIERS || ["HIGH","MEDIUM"];
  if (tiers.indexOf(paper.relevanceTag) !== -1 && String(paper.abstract || "").length >= (CONFIG.CLAUDE_MIN_ABSTRACT_LENGTH || 100)) {
    try { extractTableDataWithClaude([paper]); } catch (e) {}
  }
  appendPapersToSheet(sheet, [paper]);
  return { ok:true, title: paper.title, tag: paper.relevanceTag, score: paper.relevanceScore };
}

function dashBackfillExtractions() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty("ANTHROPIC_API_KEY")) return { ok:false, error:"ANTHROPIC_API_KEY not set in Script Properties." };
  var ss = getOrCreateSpreadsheet(), sheet = getOrCreateSheet(ss);
  var last = sheet.getLastRow();
  if (last < 2) return { ok:true, filled:0, remaining:0 };
  var rng = sheet.getRange(1, 1, last, COLUMNS.length);
  var v = rng.getValues();
  var tiers = CONFIG.CLAUDE_EXTRACT_TIERS || ["HIGH","MEDIUM"];
  var minLen = CONFIG.CLAUDE_MIN_ABSTRACT_LENGTH || 100;
  var start = new Date().getTime();
  var filled = 0, remaining = 0;
  // column I..L (0-based 8..11) targeted write-back
  var ext = [];
  for (var r = 1; r < v.length; r++) ext.push([v[r][8], v[r][9], v[r][10], v[r][11]]);
  for (var r = 1; r < v.length; r++) {
    var row = v[r];
    var title = row[3]; if (!title) continue;
    if (tiers.indexOf(row[1]) === -1) continue;
    var abs = String(row[7] || "");
    if (abs.length < minLen) continue;
    if (row[8] && row[9] && row[10] && row[11]) continue; // already has all four
    if (new Date().getTime() - start > 280000) { remaining++; continue; }
    var paper = { title: title, abstract: abs, venue: row[6], relevanceTag: row[1] };
    try {
      extractTableDataWithClaude([paper]);
      if (paper._population || paper._methods || paper._measures || paper._keyFindings) {
        ext[r-1][0] = paper._population  || row[8]  || "";
        ext[r-1][1] = paper._methods     || row[9]  || "";
        ext[r-1][2] = paper._measures    || row[10] || "";
        ext[r-1][3] = paper._keyFindings || row[11] || "";
        filled++;
      }
    } catch (e) {}
  }
  if (last > 1) sheet.getRange(2, 9, last - 1, 4).setValues(sheetRows_(ext));
  return { ok:true, filled:filled, remaining:remaining };
}



// ============================================================
// Reading List - bulk add with HCI label
// ============================================================
function READINGLIST_() { return []; }

function dashAddReadingList() {
  var DATA = READINGLIST_();
  var ss = getOrCreateSpreadsheet(), sheet = getOrCreateSheet(ss);
  var last = sheet.getLastRow();
  var titleColIdx = COLUMNS.indexOf("Title") + 1;
  var tagColIdx = COLUMNS.indexOf("Relevance Tag") + 1;
  var srcColIdx = COLUMNS.indexOf("Source") + 1;
  var pidColIdx = COLUMNS.indexOf("Paper ID") + 1;
  var ids = getExistingPaperIds(sheet).map(String);
  var over = dashGetOverriddenIds_().map(String);
  var titleRowMap = {};
  if (last >= 2) {
    var tv = sheet.getRange(2, titleColIdx, last - 1, 1).getValues();
    for (var i = 0; i < tv.length; i++) { var nt = normalizeTitle(tv[i][0]); if (nt) titleRowMap[nt] = i + 2; }
  }
  var today = new Date();
  var rows = [], added = 0, relabeled = 0;
  for (var d = 0; d < DATA.length; d++) {
    var it = DATA[d];
    var title = it[0]; if (!title) continue;
    var nt = normalizeTitle(title);
    if (titleRowMap.hasOwnProperty(nt) && titleRowMap[nt] > 0) {
      var r = titleRowMap[nt];
      sheet.getRange(r, tagColIdx).setValue("HCI");
      sheet.getRange(r, srcColIdx).setValue("Reading List");
      var pidEx = String(sheet.getRange(r, pidColIdx).getValue());
      if (pidEx && over.indexOf(pidEx) === -1) over.push(pidEx);
      relabeled++;
      titleRowMap[nt] = -1;
      continue;
    }
    if (titleRowMap.hasOwnProperty(nt)) continue;
    var pid = "star-" + (d + 1);
    if (ids.indexOf(pid) !== -1) pid = "star-" + (d + 1) + "-x";
    var authors = it[1] || "", year = it[2] || "", venue = it[3] || "", doi = it[4] || "";
    var abs = (authors ? authors + " " : "") + (year ? "(" + year + "). " : "") + title + "." + (venue ? " " + venue + "." : "");
    var score = 0;
    try { score = scoreRelevance({ title: title, abstract: abs, venue: venue }); } catch (e) { score = 0; }
    var row = [];
    row[0] = today; row[1] = "HCI"; row[2] = score; row[3] = title; row[4] = authors;
    row[5] = year; row[6] = venue; row[7] = abs.substring(0, 1000);
    row[8] = ""; row[9] = ""; row[10] = ""; row[11] = "";
    row[12] = 0; row[13] = ""; row[14] = doi; row[15] = "Reading List"; row[16] = "reading list"; row[17] = pid;
    rows.push(row);
    ids.push(pid); over.push(pid); titleRowMap[nt] = -1; added++;
  }
  if (rows.length) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, COLUMNS.length).setValues(sheetRows_(rows));
  PropertiesService.getScriptProperties().setProperty("OVERRIDDEN_IDS", JSON.stringify(over));
  Logger.log("added=" + added + " relabeled=" + relabeled + " total=" + DATA.length);
  return { added: added, relabeled: relabeled, total: DATA.length };
}



// ============================================================
// Ingest papers from pasted email / reference text (dashboard)
// Parses a pasted newsletter email, forwarded message, or list
// of titles/DOIs/links; keeps only papers relevant to the
// researcher's work; adds them with a chosen Source.
// ============================================================
function dashIngestText(rawText, source) {
  rawText = String(rawText || "").trim();
  source = String(source || "").trim() || "Manual";
  if (rawText.length < 8) return { ok:false, error:"Please paste the email text, or a paper title / DOI / link." };

  var apiKey = PropertiesService.getScriptProperties().getProperty("ANTHROPIC_API_KEY");
  if (!apiKey) return { ok:false, error:"ANTHROPIC_API_KEY is not set in Script Properties." };

  // 1) Parse candidate papers + moderate relevance judgment via Claude
  var parsed;
  try { parsed = ingestParsePapers_(rawText, apiKey); }
  catch (e) { return { ok:false, error:"Could not read that text: " + e.message }; }
  if (!parsed || !parsed.length) return { ok:false, error:"No paper references were found in that text." };

  var relevant = parsed.filter(function(p){ return p && p.relevant && p.title; });

  var ss = getOrCreateSpreadsheet(), sheet = getOrCreateSheet(ss);
  var ids = getExistingPaperIds(sheet), titles = getExistingTitles(sheet);
  var tiers = CONFIG.CLAUDE_EXTRACT_TIERS || ["HIGH","MEDIUM"];
  var minLen = CONFIG.CLAUDE_MIN_ABSTRACT_LENGTH || 100;
  var start = new Date().getTime();

  var toAdd = [], items = [], seen = {};

  for (var i = 0; i < relevant.length; i++) {
    var cand = relevant[i];
    var candNt = normalizeTitle(cand.title || "");
    if (!candNt) { items.push({ title: cand.title || "(untitled)", action: "skipped (no title)" }); continue; }
    if (seen[candNt]) continue;
    seen[candNt] = true;

    var paper = ingestLookupPaper_(cand);
    var finalTitle = (paper && paper.title) ? paper.title : cand.title;
    var finalNt = normalizeTitle(finalTitle);
    var pid = (paper && paper.paperId) ? paper.paperId : ("ingest-" + finalNt.substring(0, 60));

    if (ids.indexOf(pid) !== -1 || titles.indexOf(finalNt) !== -1 || titles.indexOf(candNt) !== -1) {
      items.push({ title: finalTitle, action: "already in library" });
      continue;
    }

    if (!paper) {
      paper = {
        paperId: pid,
        title: finalTitle,
        authors: cand.authors || "",
        year: cand.year || "",
        venue: cand.venue || "",
        abstract: cand.abstract || "",
        citationCount: 0,
        externalIds: cand.doi ? { DOI: String(cand.doi).replace(/^doi:\s*/i, "").replace(/[.,);]+$/, "") } : {},
        openAccessPdf: cand.url ? { url: cand.url } : null
      };
    }
    paper.source = source;
    paper.searchQuery = "ingest";
    paper.relevanceScore = scoreRelevance(paper);
    paper.relevanceTag = tagRelevance(paper.relevanceScore);

    if (tiers.indexOf(paper.relevanceTag) !== -1 &&
        String(paper.abstract || "").length >= minLen &&
        (new Date().getTime() - start) < 240000) {
      try { extractTableDataWithClaude([paper]); } catch (e) {}
    }

    toAdd.push(paper);
    titles.push(finalNt);
    ids.push(pid);
    items.push({ title: finalTitle, action: "added · " + paper.relevanceTag });
  }

  if (toAdd.length) appendPapersToSheet(sheet, toAdd);

  return {
    ok: true,
    source: source,
    parsed: parsed.length,
    relevant: relevant.length,
    added: toAdd.length,
    items: items
  };
}

// Ask Claude to extract paper references and judge relevance (moderate).
function ingestParsePapers_(rawText, apiKey) {
  if (rawText.length > 24000) rawText = rawText.substring(0, 24000);
  var sys =
    "You extract academic paper references from a pasted newsletter email, forwarded message, or list, " +
    "and judge each paper's relevance to a specific researcher.\n\n" +
    "RESEARCHER PROFILE:\n" +
    "Clinical psychology PhD studying the intersection of technology and psychology. Core topics: " +
    "AI conversational agents / chatbots for social and mental-health needs and their psychological impact; " +
    "adolescent use of generative AI and its effects on social behavior, development, mental health and well-being; " +
    "technology to support emotional well-being and mental health; human-computer interaction related to these; and AI ethics.\n\n" +
    "RELEVANCE (moderate strictness): set relevant=true if the paper clearly touches any of these themes, OR is plausibly borderline-relevant. " +
    "Set relevant=false ONLY when the paper is clearly unrelated (e.g. unrelated clinical medicine, hardware, or other domains with no tech-psychology, mental-health, adolescent, HCI, or AI-ethics angle).\n\n" +
    "Return ONLY a JSON array, no prose, no code fences. Each element:\n" +
    "{\"title\":\"\",\"authors\":\"\",\"year\":\"\",\"venue\":\"\",\"doi\":\"\",\"url\":\"\",\"relevant\":true,\"reason\":\"\"}\n" +
    "Use \"\" for unknown fields. Extract every distinct paper you can find. Never invent papers. If none are present, return [].";

  var payload = {
    model: CONFIG.CLAUDE_MODEL,
    max_tokens: 8192,
    system: sys,
    messages: [{ role: "user", content: "Text to analyze:\n\n" + rawText }]
  };
  var resp = UrlFetchApp.fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    contentType: "application/json",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  var code = resp.getResponseCode();
  if (code !== 200) throw new Error("Claude API " + code + ": " + resp.getContentText().substring(0, 200));
  var body = JSON.parse(resp.getContentText());
  var text = (body && body.content && body.content[0] && body.content[0].text) ? body.content[0].text : "";
  
  return parseJsonArray_(text);
}

// Robustly pull a JSON array out of a model response.
function parseJsonArray_(text) {
  text = String(text || "").trim();
  if (!text) return [];
  text = text.replace(/```json/gi, "").replace(/```/g, "").trim();
  var a = text.indexOf("["), b = text.lastIndexOf("]");
  if (a === -1 || b === -1 || b < a) return [];
  var json = text.substring(a, b + 1);
  var arr;
  try { arr = JSON.parse(json); } catch (e) { return []; }
  if (!Array.isArray(arr)) return [];
  return arr.map(function (o) {
    return {
      title: String((o && o.title) || "").trim(),
      authors: String((o && o.authors) || "").trim(),
      year: (o && o.year) || "",
      venue: String((o && o.venue) || "").trim(),
      doi: String((o && o.doi) || "").trim(),
      url: String((o && o.url) || "").trim(),
      relevant: !!(o && o.relevant),
      reason: String((o && o.reason) || "").trim()
    };
  });
}

// Look up a parsed candidate on Semantic Scholar; returns a full paper record or null.
function ingestLookupPaper_(cand) {
  var fields = ["paperId","title","authors","year","venue","abstract","citationCount","externalIds","openAccessPdf","publicationDate"].join(",");
  var base = "https://api.semanticscholar.org/graph/v1/paper/";
  var lookup = null;
  var doi = cand.doi ? String(cand.doi).replace(/^doi:\s*/i, "").replace(/[.,);]+$/, "") : "";
  var url = cand.url || "";
  var arxivMatch = url.match(/arxiv\.org\/abs\/([^\s?]+)/i);
  var s2Match = url.match(/([0-9a-f]{40})/i);
  if (doi && /10\.\d{4,9}\//.test(doi)) lookup = "DOI:" + doi;
  else if (arxivMatch) lookup = "arXiv:" + arxivMatch[1];
  else if (s2Match && /semanticscholar\.org/i.test(url)) lookup = s2Match[1];

  try {
    if (lookup) {
      var raw = s2FetchRaw(base + encodeURIComponent(lookup) + "?fields=" + fields);
      if (raw) { var obj = JSON.parse(raw); if (obj && obj.paperId) return obj; }
    }
  } catch (e) {}

  try {
    if (cand.title) {
      var results = searchSemanticScholar(cand.title);
      if (results && results.length) {
        var want = normalizeTitle(cand.title);
        for (var i = 0; i < results.length; i++) {
          if (normalizeTitle(results[i].title) === want) return results[i];
        }
        var head = want.substring(0, 40);
        if (head && normalizeTitle(results[0].title).indexOf(head) === 0) return results[0];
      }
    }
  } catch (e) {}
  return null;
}



// ============================================================
// Literature review + weekly review + enrichment backfill
// ============================================================

// Generic Claude text call with model fallback (prefers a stronger
// model for synthesis, falls back to the configured model).
function callClaudeText_(system, userContent, maxTokens, models) {
  var apiKey = PropertiesService.getScriptProperties().getProperty("ANTHROPIC_API_KEY");
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set.");
  models = models || [CONFIG.CLAUDE_MODEL];
  var lastErr = "";
  for (var i = 0; i < models.length; i++) {
    var payload = {
      model: models[i],
      max_tokens: maxTokens || 4000,
      system: system,
      messages: [{ role: "user", content: userContent }]
    };
    var resp = UrlFetchApp.fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      contentType: "application/json",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
    var code = resp.getResponseCode();
    if (code === 200) {
      var body = JSON.parse(resp.getContentText());
      var text = (body && body.content && body.content[0] && body.content[0].text) ? body.content[0].text : "";
      if (text) return { text: text, model: models[i] };
      lastErr = "empty response from " + models[i];
    } else {
      lastErr = "HTTP " + code + " for " + models[i] + ": " + resp.getContentText().substring(0, 150);
    }
  }
  throw new Error(lastErr || "All model attempts failed.");
}

var LITREVIEW_MODELS = ["claude-sonnet-4-5", "claude-sonnet-4-5-20250929", "claude-3-5-sonnet-latest", "claude-haiku-4-5-20251001"];

// Generate a PhD-grade literature review of a set of papers (by Paper ID).
function dashLitReview(paperIds, subject, mode) {
  subject = String(subject || "").trim();
  mode = String(mode || "filtered");
  if (!paperIds || !paperIds.length) return { ok: false, error: "No papers selected for review." };
  if (!PropertiesService.getScriptProperties().getProperty("ANTHROPIC_API_KEY"))
    return { ok: false, error: "ANTHROPIC_API_KEY is not set in Script Properties." };

  var idset = {};
  paperIds.forEach(function (x) { idset[String(x)] = 1; });

  var ss = getOrCreateSpreadsheet(), sheet = getOrCreateSheet(ss);
  var last = sheet.getLastRow();
  if (last < 2) return { ok: false, error: "No papers in your library." };
  var v = sheet.getRange(1, 1, last, COLUMNS.length).getValues();

  var papers = [];
  for (var r = 1; r < v.length; r++) {
    var row = v[r];
    var pid = String(row[17] || "");
    if (idset[pid]) {
      papers.push({
        title: String(row[3] || ""), authors: String(row[4] || ""), year: row[5],
        venue: String(row[6] || ""), abstract: String(row[7] || ""),
        population: String(row[8] || ""), methods: String(row[9] || ""),
        measures: String(row[10] || ""), keyFindings: String(row[11] || ""),
        citations: row[12] || 0, tag: String(row[1] || ""), score: row[2] || 0,
        source: String(row[15] || "")
      });
    }
  }
  var total = papers.length;
  if (!total) return { ok: false, error: "Could not find those papers in your library." };

  papers.sort(function (a, b) { return (b.score || 0) - (a.score || 0); });
  var CAP = 40;
  var use = papers.slice(0, CAP);
  var included = use.length;

  var studies = use.map(function (p, idx) {
    var absv = p.abstract; if (absv.length > 900) absv = absv.substring(0, 900) + "…";
    return "[" + (idx + 1) + "] " + p.title + "\n" +
      "Authors: " + (p.authors || "not reported") + " | Year: " + (p.year || "n/a") +
      " | Venue: " + (p.venue || "n/a") + " | Citations: " + p.citations + " | Relevance tag: " + (p.tag || "n/a") + "\n" +
      (p.population ? "Population/N: " + p.population + "\n" : "") +
      (p.methods ? "Methods: " + p.methods + "\n" : "") +
      (p.measures ? "Measures: " + p.measures + "\n" : "") +
      (p.keyFindings ? "Key findings: " + p.keyFindings + "\n" : "") +
      (absv ? "Abstract: " + absv + "\n" : "");
  }).join("\n");

  var weekly = (mode === "week");
  var sys =
    "You are an expert research synthesist helping a clinical-psychology PhD student write a rigorous literature review. " +
    "The student studies the intersection of technology and psychology: AI conversational agents/chatbots for social and mental-health needs and their psychological impact; adolescent use of generative AI and effects on social behavior, development, mental health and well-being; technology for emotional well-being; relevant HCI; and AI ethics.\n\n" +
    "You will be given a set of papers with whatever structured metadata is available (population & N, methods, measures, key findings, abstract). Write a genuinely useful, PhD-grade synthesis in GitHub-flavored Markdown.\n\n" +
    "STRICT RULES:\n" +
    "- Use ONLY the information provided. If a detail (e.g. sample size, effect size) is not present, write \"not reported\" rather than inventing it.\n" +
    "- Be specific and cite studies inline by bracket number and first author/year, e.g. \"[3] (Chan, 2025)\".\n" +
    "- Synthesize ACROSS studies (compare, contrast, integrate) — do not just list one-paper-at-a-time summaries.\n" +
    "- Prefer precise, scholarly prose. No filler.\n\n" +
    "REQUIRED STRUCTURE (use these Markdown headings):\n" +
    "## Overview\n(2–4 sentences: how many studies, the topics they span, year range, and the mix of designs.)\n\n" +
    "## Thematic synthesis\n(Group the literature into 2–5 themes. Under each, integrate findings across studies with inline citations.)\n\n" +
    "## Comparison matrix\n(A Markdown table with columns: Study | Population & N | Design/Methods | Measures | Key findings | What it adds. One row per study, in the bracket order given. Use \"not reported\" for missing cells.)\n\n" +
    "## Convergence and divergence\n(Where do findings agree, and where do they conflict or remain unsettled?)\n\n" +
    "## Methodological appraisal\n(Design strengths and limitations across the set: sampling, measures, causal inference, generalizability, etc.)\n\n" +
    "## Gaps and open questions\n(Concrete, dissertation-relevant gaps and next-study ideas suggested by this set.)\n" +
    (weekly ?
      "\nThis is a WEEKLY digest of newly added papers. Begin with a \"## This week at a glance\" section BEFORE Overview: 3–6 bullet points on what is new and notable, and a prioritized \"Read first\" list (2–3 papers) with a one-line reason each, before the sections above.\n" : "") +
    (subject ?
      "\nThe student asked you to frame the review around this focus: \"" + subject + "\". Foreground evidence relevant to it, and add a final \"## How this maps to your focus\" section connecting the set to that question.\n" : "");

  var userContent = "Here are " + included + " papers" + (total > included ? " (the " + included + " most relevant of " + total + " in the set)" : "") +
    (subject ? "; focus: \"" + subject + "\"" : "") + ".\n\n" + studies +
    "\n\nWrite the review now in Markdown, following the required structure exactly.";

  var out;
  try { out = callClaudeText_(sys, userContent, 6000, LITREVIEW_MODELS); }
  catch (e) { return { ok: false, error: "Review generation failed: " + e.message }; }

  return { ok: true, markdown: out.text, model: out.model, included: included, total: total, subject: subject, mode: mode };
}

// Backfill missing links, abstracts, and extractions (esp. reading-list / HCI papers).
// Time-budgeted and resumable via the ENRICHED_IDS script property. Run repeatedly until remaining = 0.
function dashEnrichMissing(maxItems) {
  var props = PropertiesService.getScriptProperties();
  var apiKey = props.getProperty("ANTHROPIC_API_KEY");
  var enriched = {};
  try { (JSON.parse(props.getProperty("ENRICHED_IDS") || "[]")).forEach(function (x) { enriched[String(x)] = 1; }); } catch (e) {}

  var ss = getOrCreateSpreadsheet(), sheet = getOrCreateSheet(ss);
  var last = sheet.getLastRow();
  if (last < 2) return { ok: true, processed: 0, remaining: 0 };
  var v = sheet.getRange(1, 1, last, COLUMNS.length).getValues();

  var fields = ["paperId","title","authors","year","venue","abstract","citationCount","externalIds","openAccessPdf"].join(",");
  var base = "https://api.semanticscholar.org/graph/v1/paper/";
  var tiers = ["HIGH","MEDIUM","HCI"];
  var start = new Date().getTime();
  var limit = maxItems || 100000;

  var processed = 0, found = 0, notFound = 0, extracted = 0, linked = 0, remaining = 0, changed = false;

  for (var r = 1; r < v.length; r++) {
    var row = v[r];
    var pid = String(row[17] || "");
    var title = String(row[3] || "");
    if (!title) continue;

    var abstract = String(row[7] || "");
    var doi = String(row[14] || "");
    var oa = String(row[13] || "");
    var linkMissing = (!doi && !oa);
    var abstractShort = abstract.length < 60;
    var isMinimal = /^(star-|ingest-)/.test(pid);
    var need = !enriched[pid] && (linkMissing || abstractShort || isMinimal);
    if (!need) continue;

    if (processed >= limit || (new Date().getTime() - start) > 270000) { remaining++; continue; }

    var paper = null;
    try {
      var lk = null;
      var cleanDoi = doi.replace(/^doi:\s*/i, "").replace(/[.,);]+$/, "");
      if (cleanDoi && /10\.\d{4,9}\//.test(cleanDoi)) lk = "DOI:" + cleanDoi;
      if (lk) { var raw = s2FetchRaw(base + encodeURIComponent(lk) + "?fields=" + fields); if (raw) { var o = JSON.parse(raw); if (o && o.paperId) paper = o; } }
      if (!paper) {
        var results = searchSemanticScholar(title);
        if (results && results.length) {
          var want = normalizeTitle(title);
          for (var k = 0; k < results.length; k++) { if (normalizeTitle(results[k].title) === want) { paper = results[k]; break; } }
          if (!paper) { var head = want.substring(0, 40); if (head && normalizeTitle(results[0].title).indexOf(head) === 0) paper = results[0]; }
        }
      }
    } catch (e) {}

    processed++;
    if (paper) {
      found++;
      var newAbs = String(paper.abstract || "");
      if (newAbs.length > abstract.length) { row[7] = newAbs; changed = true; }
      if (!row[6] && paper.venue) { row[6] = paper.venue; changed = true; }
      if (!row[5] && paper.year) { row[5] = paper.year; changed = true; }
      if (paper.citationCount != null) { row[12] = paper.citationCount; changed = true; }
      var pdoi = (paper.externalIds && paper.externalIds.DOI) || "";
      if (!row[14] && pdoi) { row[14] = pdoi; changed = true; linked++; }
      var poa = externalLink_(paper.openAccessPdf?.url);
      if (!row[13] && poa) { row[13] = poa; changed = true; if (!pdoi) linked++; }

      var absNow = String(row[7] || "");
      var needExt = !(row[8] && row[9] && row[10] && row[11]);
      if (apiKey && needExt && tiers.indexOf(String(row[1])) !== -1 && absNow.length >= 100 && (new Date().getTime() - start) < 270000) {
        try {
          var pp = { title: title, abstract: absNow, venue: row[6], relevanceTag: row[1] };
          extractTableDataWithClaude([pp]);
          if (pp._population || pp._methods || pp._measures || pp._keyFindings) {
            row[8] = pp._population || row[8] || "";
            row[9] = pp._methods || row[9] || "";
            row[10] = pp._measures || row[10] || "";
            row[11] = pp._keyFindings || row[11] || "";
            extracted++; changed = true;
          }
        } catch (e) {}
      }
    } else {
      notFound++;
    }
    enriched[pid] = 1;
  }

  if (changed) sheet.getRange(1, 1, last, COLUMNS.length).setValues(sheetRows_(v));
  props.setProperty("ENRICHED_IDS", JSON.stringify(Object.keys(enriched)));

  return { ok: true, processed: processed, found: found, notFound: notFound, linked: linked, extracted: extracted, remaining: remaining };
}

function fmtDateAdded_(x){
  if(x===null||x===undefined||x==="") return "";
  var TZ=(typeof CONFIG!=="undefined"&&CONFIG.TIMEZONE)?CONFIG.TIMEZONE:"America/Los_Angeles";
  if(Object.prototype.toString.call(x)==="[object Date]"){ if(isNaN(x.getTime())) return ""; return Utilities.formatDate(x,TZ,"yyyy-MM-dd"); }
  var s=String(x);
  var mm=s.match(/^\d{4}-\d{2}-\d{2}/);
  if(mm) return mm[0];
  var d=new Date(s);
  if(!isNaN(d.getTime())) return Utilities.formatDate(d,TZ,"yyyy-MM-dd");
  return s.slice(0,10);
}

function dashSheetBase_(){
  var ss=getOrCreateSpreadsheet(), sheet=getOrCreateSheet(ss);
  return "https://docs.google.com/spreadsheets/d/"+ss.getId()+"/edit#gid="+sheet.getSheetId();
}


// ============================================================
// V16 additions: human-readable source labels, Read tracking,
// publication-date backfill (month + year), Zotero export data.
// ============================================================
function dashSourceLabel_(source, q){
  source = String(source || "").trim();
  q = String(q || "").trim();
  if (!source) return "";
  if (source === "S2 Keyword" || source === "Keyword") {
    var human = q && q !== "seed-based" && (/\s/.test(q) || /[g-z]/i.test(q)) && !/^[0-9a-f]{16,}$/i.test(q);
    return human ? ("Semantic Scholar keyword search: " + q) : "Semantic Scholar keyword search";
  }
  if (source === "Recommendation")
    return "Semantic Scholar Recommendation";
  if (source.indexOf("Author:") === 0)
    return "Author tracking — " + source.replace(/^Author:\s*/, "");
  if (source === "PsyArXiv")
    return "PsyArXiv preprint server";
  if (source === "Manual")
    return "Manually added by you";
  return source; // ingested / reading-list sources are already written out
}

function dashGetReadIds_(){
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty("READ_IDS") || "[]"); }
  catch(e){ return []; }
}
function dashReadIndex_(){
  var idx = {}; dashGetReadIds_().forEach(function(x){ idx[String(x)] = 1; }); return idx;
}
function dashToggleRead(paperId, on){
  paperId = String(paperId || "");
  if (!paperId) return { ok:false, error:"No paper id." };
  var props = PropertiesService.getScriptProperties();
  var ids = dashGetReadIds_();
  var i = ids.indexOf(paperId);
  if (on && i === -1) ids.push(paperId);
  else if (!on && i !== -1) ids.splice(i, 1);
  props.setProperty("READ_IDS", JSON.stringify(ids));
  return { ok:true, read: !!on };
}

function dashGetPubDates_(){ return readBigJson_("PUB_DATES", {}); }
function dashPubIndex_(){ return dashGetPubDates_(); }

// Resumable: fills PUB_DATES with "YYYY-MM" (or "YYYY") per paper. Run until remaining = 0.
function dashBackfillPubDates(maxItems){
  var props = PropertiesService.getScriptProperties();
  var map = dashGetPubDates_();
  var ss = getOrCreateSpreadsheet(), sheet = getOrCreateSheet(ss);
  var last = sheet.getLastRow();
  if (last < 2) return { ok:true, processed:0, found:0, remaining:0 };
  var v = sheet.getRange(1, 1, last, COLUMNS.length).getValues();
  var fields = "paperId,publicationDate,year";
  var base = "https://api.semanticscholar.org/graph/v1/paper/";
  var start = new Date().getTime();
  var limit = maxItems || 100000;
  var processed = 0, found = 0, remaining = 0, changed = false;
  for (var r = 1; r < v.length; r++){
    var row = v[r]; var pid = String(row[17] || ""); var title = String(row[3] || "");
    if (!title || !pid) continue;
    if (map[pid]) continue;
    if (processed >= limit || (new Date().getTime() - start) > 270000){ remaining++; continue; }
    var doi = String(row[14] || "").replace(/^doi:\s*/i, "").replace(/[.,);]+$/, "");
    var pub = "";
    try {
      var paper = null;
      if (doi && /10\.\d{4,9}\//.test(doi)){
        var raw = s2FetchRaw(base + encodeURIComponent("DOI:" + doi) + "?fields=" + fields);
        if (raw){ var o = JSON.parse(raw); if (o && o.paperId) paper = o; }
      }
      if (!paper){
        var res = searchSemanticScholar(title);
        if (res && res.length){
          var want = normalizeTitle(title);
          for (var k = 0; k < res.length; k++){ if (normalizeTitle(res[k].title) === want){ paper = res[k]; break; } }
        }
      }
      if (paper){ pub = String(paper.publicationDate || ""); if (!pub && paper.year) pub = String(paper.year); }
    } catch(e){}
    processed++;
    if (pub){ map[pid] = (pub.length >= 7) ? pub.substring(0,7) : pub.substring(0,4); found++; }
    else { map[pid] = row[5] ? String(row[5]) : ""; }
    changed = true;
  }
  if (changed) writeBigJson_("PUB_DATES", map);
  return { ok:true, processed:processed, found:found, remaining:remaining };
}


// Keep the sheet ordered newest-first (Date Added descending).
function sortSheetByDateDesc_(sheet){
  if(!sheet){ var ss=getOrCreateSpreadsheet(); sheet=getOrCreateSheet(ss); }
  var last=sheet.getLastRow();
  if(last<3) return;
  sheet.getRange(2,1,last-1,COLUMNS.length).sort({column:1, ascending:false});
}
function dashSortSheet(){ sortSheetByDateDesc_(); return {ok:true}; }

// Self-completing background backfill for publication months.
function pubDateBackfillTick(){
  var r = dashBackfillPubDates();
  if(r && r.remaining === 0){
    var trigs = ScriptApp.getProjectTriggers();
    for(var i=0;i<trigs.length;i++){ if(trigs[i].getHandlerFunction()==='pubDateBackfillTick') ScriptApp.deleteTrigger(trigs[i]); }
  }
}
function installPubDateBackfillTrigger(){
  var trigs = ScriptApp.getProjectTriggers();
  for(var i=0;i<trigs.length;i++){ if(trigs[i].getHandlerFunction()==='pubDateBackfillTick') ScriptApp.deleteTrigger(trigs[i]); }
  ScriptApp.newTrigger('pubDateBackfillTick').timeBased().everyMinutes(10).create();
  return {ok:true, installed:true};
}

// ============================================================
// V18: save open-access PDFs to a Google Drive folder.
// Filename: FirstAuthorLastName_Year_Month (with _1/_2 on collision).
// ============================================================
function getPdfFolder_(){
  var props=PropertiesService.getScriptProperties();
  var id=props.getProperty('PDF_FOLDER_ID');
  if(id){ try{ return DriveApp.getFolderById(id); }catch(e){} }
  var folder=DriveApp.createFolder('GenAI Literature PDFs');
  props.setProperty('PDF_FOLDER_ID', folder.getId());
  return folder;
}
function pdfAuthorLast_(authors){
  var s=String(authors||'').trim();
  if(!s) return 'Unknown';
  var first = s.indexOf(';')!==-1 ? s.split(';')[0] : s.split(',')[0];
  first=String(first||'').trim();
  var parts=first.split(/\s+/).filter(Boolean);
  var lastName=parts.length?parts[parts.length-1]:first;
  lastName=lastName.replace(/[^A-Za-z0-9\-]/g,'');
  return lastName||'Unknown';
}
function pdfBaseName_(authors, year, pubDate){
  var last=pdfAuthorLast_(authors);
  var y='', m='';
  var pub=String(pubDate||'');
  var mm=/^(\d{4})-(\d{2})/.exec(pub);
  if(mm){ y=mm[1]; m=mm[2]; }
  else { var ym=/(\d{4})/.exec(pub) || /(\d{4})/.exec(String(year||'')); if(ym) y=ym[1]; }
  return last + (y?('_'+y):'') + (m?('_'+m):'');
}
// Resumable: fetch open-access PDFs and save to the Drive folder. Run until remaining = 0.
function dashSavePdfs(maxItems){
  var props=PropertiesService.getScriptProperties();
  var done={}; readBigJson_('PDF_DONE', []).forEach(function(x){ done[String(x)]=1; });
  var pub=readBigJson_('PUB_DATES', {});
  var ss=getOrCreateSpreadsheet(), sheet=getOrCreateSheet(ss);
  var last=sheet.getLastRow();
  if(last<2) return {ok:true, saved:0, attempted:0, remaining:0};
  var v=sheet.getRange(1,1,last,COLUMNS.length).getValues();
  var start=new Date().getTime();
  var limit=maxItems||100000;
  var folder=null, usedNames=null;
  var savedCount=0, attempted=0, remaining=0, changed=false;
  for(var r=1;r<v.length;r++){
    var row=v[r]; var pid=String(row[17]||''); var title=String(row[3]||'');
    if(!title||!pid) continue;
    if(done[pid]) continue;
    var oa=externalLink_(row[13]);
    if(!oa){ done[pid]=1; changed=true; continue; }
    if(attempted>=limit || (new Date().getTime()-start)>270000){ remaining++; continue; }
    var blob=null;
    try{
      var resp=UrlFetchApp.fetch(oa, {muteHttpExceptions:true, followRedirects:true});
      if(resp.getResponseCode()===200){
        var b=resp.getBlob(); var bytes=b.getBytes();
        var ct=''; var hh=resp.getAllHeaders(); for(var k in hh){ if(String(k).toLowerCase()==='content-type'){ ct=String(hh[k]).toLowerCase(); } }
        var isPdf = ct.indexOf('pdf')!==-1 || (bytes.length>4 && bytes[0]===0x25 && bytes[1]===0x50 && bytes[2]===0x44 && bytes[3]===0x46);
        if(isPdf) blob=b;
      }
    }catch(e){}
    attempted++; done[pid]=1; changed=true;
    if(blob){
      if(!folder) folder=getPdfFolder_();
      if(usedNames===null){ usedNames={}; var it=folder.getFiles(); while(it.hasNext()){ usedNames[it.next().getName()]=1; } }
      var base=pdfBaseName_(row[4], row[5], pub[pid]||'');
      var name=base+'.pdf', nn=1;
      while(usedNames[name]){ name=base+'_'+nn+'.pdf'; nn++; }
      usedNames[name]=1;
      blob.setName(name);
      try{ folder.createFile(blob); savedCount++; }catch(e){}
    }
  }
  if(changed){ writeBigJson_('PDF_DONE', Object.keys(done)); }
  return {ok:true, saved:savedCount, attempted:attempted, remaining:remaining};
}
// Persistent 30-min maintenance: keeps publication months and PDFs current for new papers.
function maintenanceTick(){
  try{ dashBackfillPubDates(60); }catch(e){}
  try{ dashSavePdfs(25); }catch(e){}
}
function installMaintenanceTrigger(){
  var trigs=ScriptApp.getProjectTriggers();
  for(var i=0;i<trigs.length;i++){ if(trigs[i].getHandlerFunction()==='maintenanceTick') ScriptApp.deleteTrigger(trigs[i]); }
  ScriptApp.newTrigger('maintenanceTick').timeBased().everyMinutes(30).create();
  return {ok:true, installed:true};
}

// Chunked property storage (works around the 9KB-per-value limit for large libraries).
function writeBigJson_(prefix, obj){
  var props=PropertiesService.getScriptProperties();
  var s=JSON.stringify(obj); var CH=8000;
  var n=Math.max(1, Math.ceil(s.length/CH));
  var pieces={}; pieces[prefix+'_N']=String(n);
  for(var i=0;i<n;i++){ pieces[prefix+'_'+i]=s.substr(i*CH, CH); }
  props.setProperties(pieces);
  props.deleteProperty(prefix);
  for(var j=n;j<n+40;j++){ props.deleteProperty(prefix+'_'+j); }
}
function readBigJson_(prefix, fallback){
  var props=PropertiesService.getScriptProperties();
  var nRaw=props.getProperty(prefix+'_N');
  if(nRaw===null){ var single=props.getProperty(prefix); if(single){ try{ return JSON.parse(single); }catch(e){} } return fallback; }
  var n=parseInt(nRaw,10)||0; var s='';
  for(var i=0;i<n;i++){ s+=(props.getProperty(prefix+'_'+i)||''); }
  try{ return JSON.parse(s); }catch(e){ return fallback; }
}

function dashPubStats(){
  var m=dashGetPubDates_();
  var keys=Object.keys(m), withMonth=0, yearOnly=0, other=0;
  keys.forEach(function(k){ var v=String(m[k]||''); if(/^\d{4}-\d{2}/.test(v)) withMonth++; else if(/^\d{4}$/.test(v)) yearOnly++; else other++; });
  var trigs=ScriptApp.getProjectTriggers().map(function(t){return t.getHandlerFunction();});
  Logger.log('PUB_DATES total='+keys.length+' withMonth='+withMonth+' yearOnly='+yearOnly+' other='+other);
  Logger.log('Triggers: '+trigs.join(', '));
  Logger.log('Samples: '+keys.slice(0,6).map(function(k){return k.slice(0,6)+':'+m[k];}).join(' | '));
  return {total:keys.length, withMonth:withMonth, yearOnly:yearOnly};
}

// ============================================================
// RECIPIENTS & SUBSCRIPTIONS  (added for mentor sharing + opt-out)
// ============================================================
// Subscribers stored as Script Property "SUBSCRIBERS":
//   { "email": { "daily": true, "weekly": false }, ... }
// Owner (CONFIG.EMAIL) always gets daily + weekly and is not listed here.

function normEmail_(e) { return String(e || "").trim().toLowerCase(); }

function getSubscribers_() {
  var raw = PropertiesService.getScriptProperties().getProperty("SUBSCRIBERS");
  try { return raw ? JSON.parse(raw) : {}; } catch (e) { return {}; }
}
function saveSubscribers_(obj) {
  PropertiesService.getScriptProperties().setProperty("SUBSCRIBERS", JSON.stringify(obj || {}));
}
function subSalt_() {
  var props = PropertiesService.getScriptProperties();
  var s = props.getProperty("SUB_SALT");
  if (!s) { s = Utilities.getUuid(); props.setProperty("SUB_SALT", s); }
  return s;
}
function subToken_(email) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, normEmail_(email) + subSalt_());
  return raw.map(function(b){ return ((b & 0xff) + 0x100).toString(16).slice(1); }).join("").slice(0, 16);
}
function getRecipients_(type) {
  var subs = getSubscribers_();
  var out = [CONFIG.EMAIL], seen = {}; seen[normEmail_(CONFIG.EMAIL)] = 1;
  Object.keys(subs).forEach(function(email){
    if (subs[email] && subs[email][type] && !seen[normEmail_(email)]) { seen[normEmail_(email)] = 1; out.push(email); }
  });
  return out;
}
function paperHasAI_(p) {
  var t = ((p.title || "") + " " + (p.abstract || "") + " " + (p.venue || "")).toLowerCase();
  return CONCEPTS.GENAI.some(function(k){ return t.indexOf(k) !== -1; });
}
// Inclusion gate for the automated discovery path (addIfNew). A paper is
// kept only if it has a generative-AI term AND at least one mental-health,
// developmental, or discipline term. Fails the gate -> dropped entirely
// (never scored into the sheet, never extracted, never emailed).
// NOTE: manual add + dashIngestText are intentionally NOT gated (human overrides).
function paperIsIncludable_(paper) {
  var text = ((paper.title || "") + " " + (paper.abstract || "") + " " + (paper.venue || "")).toLowerCase();
  var has  = function(arr){ return arr.some(function(k){ return text.indexOf(k) !== -1; }); };
  var hasAI    = has(CONCEPTS.GENAI);
  var hasMH    = has(CONCEPTS.PSYCH_MH);
  var hasDev   = has(CONCEPTS.DEVELOPMENT);
  var hasField = has(CONCEPTS.DISCIPLINE);
  return hasAI && (hasMH || hasDev || hasField);
}
function buildSubFooter_(type, email) {
  var base = ""; try { base = webAppUrl_(); } catch (e) {}
  if (!base) return "";
  var t = subToken_(email), e = encodeURIComponent(email);
  var unsub = base + "?action=unsub&type=" + type + "&e=" + e + "&t=" + t;
  var html = '<p style="font-size:11px;color:#aaa;margin-top:14px;">';
  if (type === "daily") {
    var subs = getSubscribers_(), rec = subs[normEmail_(email)];
    if (!(rec && rec.weekly)) {
      var subw = base + "?action=sub&type=weekly&e=" + e + "&t=" + t;
      html += '<a href="' + escapeHtml_(subw) + '" style="color:#7a6000;">Subscribe to the weekly Best Of</a> &nbsp;&middot;&nbsp; ';
    }
  }
  html += "You are receiving the " + type + " GenAI literature digest. ";
  html += '<a href="' + escapeHtml_(unsub) + '" style="color:#aaa;">Unsubscribe</a>.</p>';
  return html;
}
function sendDigestToRecipients_(type, subject, baseHtml) {
  var recips = getRecipients_(type);
  recips.forEach(function(email){
    var isOwner = normEmail_(email) === normEmail_(CONFIG.EMAIL);
    var html = isOwner ? baseHtml : baseHtml + buildSubFooter_(type, email);
    try { GmailApp.sendEmail(email, subject, "", { htmlBody: html }); }
    catch (err) { console.error("Send failed for " + email + ": " + err.message); }
  });
  console.log(type + " digest sent to " + recips.length + " recipient(s): " + recips.join(", "));
}
function handleSubAction_(e) {
  var p = (e && e.parameter) || {};
  var email = normEmail_(p.e);
  var type = (p.type === "weekly") ? "weekly" : "daily";
  var valid = email && p.t && p.t === subToken_(email);
  var msg;
  if (!valid) {
    msg = "This link is invalid or has expired. Please contact the sender.";
  } else if (email === normEmail_(CONFIG.EMAIL)) {
    msg = "This is the owner address; it is managed directly in the script.";
  } else {
    var subs = getSubscribers_();
    var rec = subs[email] || { daily: false, weekly: false };
    if (p.action === "unsub") {
      rec[type] = false;
      if (!rec.daily && !rec.weekly) { delete subs[email]; } else { subs[email] = rec; }
      saveSubscribers_(subs);
      msg = "You have been unsubscribed from the " + type + " GenAI literature digest.";
    } else if (p.action === "sub") {
      rec[type] = true; subs[email] = rec;
      saveSubscribers_(subs);
      msg = "You are now subscribed to the " + type + " GenAI literature digest.";
    } else {
      msg = "Unknown request.";
    }
  }
  return HtmlService.createHtmlOutput(
    '<div style="font-family:Georgia,serif;max-width:520px;margin:40px auto;color:#1a1a1a;">' +
    '<h2 style="border-bottom:2px solid #333;padding-bottom:8px;">GenAI Literature Digest</h2>' +
    '<p style="font-size:15px;">' + msg + '</p></div>'
  ).setTitle("GenAI Literature Digest");
}
// --- Admin helpers (run manually from the editor) ---
function addSubscriber(email, daily, weekly) {
  email = normEmail_(email);
  if (!email) throw new Error("email required");
  var subs = getSubscribers_();
  subs[email] = { daily: daily !== false, weekly: weekly === true };
  saveSubscribers_(subs);
  console.log("Subscribers: " + JSON.stringify(subs));
  return subs;
}
function removeSubscriber(email) {
  email = normEmail_(email);
  var subs = getSubscribers_(); delete subs[email]; saveSubscribers_(subs);
  console.log("Subscribers: " + JSON.stringify(subs));
  return subs;
}
function listSubscribers() { console.log(JSON.stringify(getSubscribers_(), null, 2)); }

// ------------------------------------------------------------
// TEMP: preview the new mentor-rating buttons + HCI + grouped
// links with two sample papers. Sends ONLY to CONFIG.EMAIL.
// No sheet writes, no API calls. Safe to delete after testing.
// ------------------------------------------------------------
function testMentorDigest() {
  var webapp = '';
  try { webapp = webAppUrl_() || ''; } catch (e) { webapp = 'ERR:' + e; }
  function al(list){ return list.map(function(a){ return a.name; }).slice(0,3).join(', ') + (list.length>3 ? ' et al.' : ''); }
  var samples = [
    { paperId:'TESTHIGH-001', relevanceTag:'HIGH', relevanceScore:78,
      title:'Adolescent Use of Generative AI Companions and Loneliness: A Preregistered Study',
      authors:[{name:'A. Researcher'},{name:'B. Scholar'},{name:'C. Scientist'},{name:'D. Extra'}],
      year:2026, venue:'Journal of Adolescent Health', citationCount:4,
      abstract:'We examined associations between virtual-friend chatbot use and loneliness among 3,000 adolescents ages 11 to 16.',
      publicationDate:'2026-07-10', source:'S2 Keyword',
      externalIds:{DOI:'10.1000/example.high'}, openAccessPdf:{url:'https://example.org/high.pdf'},
      _population:'3,065 adolescents ages 11 to 16 (US public schools)',
      _methods:'Preregistered binary logistic regression; confirmatory factor analysis',
      _measures:'K6 distress, UCLA loneliness, anti-mattering, connectedness',
      _keyFindings:'Virtual-friend use associated with higher social disconnection after controls',
      _why:'Large preregistered sample directly linking companion-AI use to social disconnection in early adolescents.' },
    { paperId:'TESTHIGH-003', relevanceTag:'HIGH', relevanceScore:71,
      title:'Chatbot-Delivered CBT for Adolescent Anxiety: A Randomized Controlled Trial',
      authors:[{name:'G. Clinician'},{name:'H. Trialist'}],
      year:2026, venue:'JAMA Pediatrics', citationCount:2,
      abstract:'A randomized controlled trial of an LLM-based CBT chatbot for adolescents with elevated anxiety.',
      publicationDate:'2026-07-09', source:'S2 Keyword',
      externalIds:{DOI:'10.1000/example.rct'}, openAccessPdf:{url:'https://example.org/rct.pdf'},
      _population:'180 adolescents ages 13 to 17 with elevated anxiety',
      _methods:'Two-arm RCT vs. waitlist; 8-week intervention',
      _measures:'GAD-7, PHQ-A, working alliance',
      _keyFindings:'Moderate reductions in anxiety vs. waitlist; alliance ratings comparable to human-guided care',
      _why:'One of the first RCTs of an LLM-based therapy chatbot in a clinical adolescent sample.' },
    { paperId:'TESTMED-002', relevanceTag:'MEDIUM', relevanceScore:44,
      title:'Designing Trustworthy Mental-Health Chatbots: An HCI Perspective',
      authors:[{name:'E. Designer'},{name:'F. Engineer'}],
      year:2026, venue:'CHI 2026', citationCount:1,
      abstract:'This paper explores interface patterns that support safety in mental-health chatbots.',
      publicationDate:'2026-07-08', source:'PsyArXiv',
      externalIds:{DOI:'10.1000/example.med'}, openAccessPdf:{url:'https://example.org/med.pdf'},
      _population:'Design study (24 participants)',
      _methods:'Design probes and usability testing',
      _measures:'Trust, perceived safety, task completion',
      _keyFindings:'Transparent escalation cues increased perceived safety',
      _why:'Concrete design guidance for safety cues in mental-health chatbots.' },
    { paperId:'TESTBROAD-004', relevanceTag:'BROAD', relevanceScore:22,
      title:'Large Language Models in Education: A Scoping Review',
      authors:[{name:'I. Reviewer'},{name:'J. Author'}],
      year:2025, venue:'Computers & Education', citationCount:15,
      abstract:'A broad scoping review of large language model applications across educational settings, tools, and outcomes.',
      publicationDate:'2025-12-01', source:'S2 Keyword',
      externalIds:{DOI:'10.1000/example.broad'}, openAccessPdf:null,
      _why:'' }
  ];
  var today = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'MMM d, yyyy');
  var extractedCount = samples.filter(function(p){ return p._keyFindings; }).length;

  var html = '<div style="font-family:Georgia,serif;width:100%;max-width:1200px;margin:0 auto;color:#1a1a1a;">'
    + '<h2 style="border-bottom:2px solid #333;padding-bottom:8px;">TEST PREVIEW — GenAI x Mental Health · Daily Digest</h2>'
    + '<p style="color:#666;font-size:13px;">' + today + ' · ' + samples.length + ' new papers · ' + extractedCount + ' auto-annotated'
    + (webapp ? '' : ' &nbsp;(no web-app deployment detected — rating buttons hidden)') + '</p>';

  // Top 3 box (same placement as the real digest; reasons are canned for the preview)
  var top3 = samples.slice().sort(function(a,b){ return b.relevanceScore - a.relevanceScore; }).slice(0,3);
  html += '<div style="border:1px solid #c5cae9;background:#f5f6fc;border-radius:6px;padding:14px 16px;margin-bottom:8px;">'
    + '<h3 style="margin:0 0 10px;color:#3949ab;">Top 3 to Read Today</h3>';
  top3.forEach(function(p, i){
    html += '<div style="margin-bottom:12px;">'
      + '<div style="font-weight:bold;font-size:15px;">' + (i+1) + '. ' + p.title + '</div>'
      + '<div style="font-size:12px;color:#555;">' + al(p.authors) + ' · ' + p.venue + ' · ' + p.year + '</div>'
      + '<div style="font-style:italic;color:#333;font-size:13px;margin-top:3px;">' + p._why + '</div></div>';
  });
  html += '</div>';

  // Relevance sections — identical structure to sendDailyDigest
  [ {tag:'HIGH', label:'High Relevance', color:'#2d6a2d'},
    {tag:'MEDIUM', label:'Medium Relevance', color:'#7a6000'},
    {tag:'BROAD', label:'Broad Results', color:'#555'} ].forEach(function(s){
    var sp = samples.filter(function(p){ return p.relevanceTag === s.tag; });
    if (!sp.length) return;
    html += '<h3 style="color:' + s.color + ';margin-top:28px;margin-bottom:12px;border-left:4px solid ' + s.color + ';padding-left:10px;">' + s.label + ' (' + sp.length + ')</h3>';
    sp.forEach(function(p){ html += buildPaperCard(p, CONFIG.CLAUDE_EXTRACT_TIERS.indexOf(p.relevanceTag) !== -1); });
  });

  html += '<hr style="margin-top:30px;border:none;border-top:1px solid #ddd;">'
    + '<p style="font-size:12px;color:#888;">' + buildResourceLinks_(getOrCreateSpreadsheet().getUrl())
    + '<br>Sources: S2 keywords · author tracking · recommendations · PsyArXiv'
    + '<br>HIGH + MEDIUM papers auto-annotated via LLM with Population, Methods, Measures, Key Findings.</p></div>';

  MailApp.sendEmail({ to: CONFIG.EMAIL, subject: 'TEST — Research Lit Digest preview (full layout)', htmlBody: html });
  Logger.log('Sent full-layout test preview to ' + CONFIG.EMAIL + ' | webapp=' + webapp);
}


// --- Editable topic tags (2026-07-15) ---
function dashSetTags(paperId, tags){
  var ss = getOrCreateSpreadsheet(), sheet = getOrCreateSheet(ss);
  var row = dashFindRowByPaperId_(sheet, paperId);
  if (row < 0) return { ok:false, error:'Paper not found.' };
  var clean = (tags||[]).map(function(t){ return String(t).replace(/[,'"]/g,' ').replace(/\s+/g,' ').trim(); }).filter(Boolean);
  var seen = {}, out = [];
  clean.forEach(function(t){ var k=t.toLowerCase(); if(!seen[k]){ seen[k]=1; out.push(t); } });
  var tagsCol = COLUMNS.indexOf('Tags')+1;
  sheet.getRange(row, tagsCol).setValue(sheetLiteral_(out.join(', ')));
  var props = PropertiesService.getScriptProperties();
  var ids = dashGetTagOverriddenIds_();
  if (ids.indexOf(String(paperId)) === -1){ ids.push(String(paperId)); props.setProperty('TAG_OVERRIDDEN_IDS', JSON.stringify(ids)); }
  var known = DASH.SUBJECTS.map(function(s){ return s.key.toLowerCase(); });
  var custom = dashGetCustomTags_(); var changed=false;
  out.forEach(function(t){ var lk=t.toLowerCase(); if(known.indexOf(lk)===-1 && custom.map(function(c){return c.toLowerCase();}).indexOf(lk)===-1){ custom.push(t); changed=true; } });
  if(changed) props.setProperty('CUSTOM_TAGS', JSON.stringify(custom));
  return { ok:true, tags: out };
}
function dashGetTagOverriddenIds_(){ try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('TAG_OVERRIDDEN_IDS')||'[]'); } catch(e){ return []; } }
function dashGetCustomTags_(){ try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('CUSTOM_TAGS')||'[]'); } catch(e){ return []; } }


// Lazy abstract loader (2026-07-15): abstracts fetched in a 2nd background call, not in the main payload.
function dashGetAbstracts(){
  var ss = getOrCreateSpreadsheet(), sheet = getOrCreateSheet(ss);
  var last = sheet.getLastRow();
  if (last < 2) return {};
  var vals = sheet.getRange(2, 1, last-1, COLUMNS.length).getValues();
  var map = {};
  for (var i=0;i<vals.length;i++){ var pid = String(vals[i][17]||''); if (pid) map[pid] = vals[i][7] || ''; }
  return map;
}

function dashMergeTags_(auto, force){ auto=auto||[]; force=force||[]; for(var i=0;i<force.length;i++){ if(force[i] && auto.indexOf(force[i])<0) auto.push(force[i]); } return auto; }

function dashIngestReadingList(items){ var ss=getOrCreateSpreadsheet(), sheet=getOrCreateSheet(ss); var tiers=CONFIG.CLAUDE_EXTRACT_TIERS||["HIGH","MEDIUM"]; var minLen=CONFIG.CLAUDE_MIN_ABSTRACT_LENGTH||100; var base="https://api.semanticscholar.org/graph/v1/paper/"; var fields="paperId,title,authors,year,venue,abstract,citationCount,externalIds,openAccessPdf,publicationDate"; try{ var subjKeys=(typeof DASH!=="undefined"&&DASH.SUBJECTS)?DASH.SUBJECTS.map(function(s){return s.key;}):[]; var props=PropertiesService.getScriptProperties(); var custom=[]; try{ custom=JSON.parse(props.getProperty("CUSTOM_TAGS")||"[]"); }catch(e){} var changed=false; for(var a=0;a<items.length;a++){ var ff=items[a].force||[]; for(var b=0;b<ff.length;b++){ var t=ff[b]; if(t&&subjKeys.indexOf(t)<0&&custom.indexOf(t)<0){ custom.push(t); changed=true; } } } if(changed) props.setProperty("CUSTOM_TAGS", JSON.stringify(custom)); }catch(e){} var out={added:0,dup:0,notfound:0,details:[]}; for(var i=0;i<items.length;i++){ var it=items[i]; var paper=null; if(it.doi){ try{ var raw=s2FetchRaw(base+encodeURIComponent("DOI:"+it.doi)+"?fields="+fields); if(raw){ var obj=JSON.parse(raw); if(obj&&obj.paperId) paper=obj; } }catch(e){} } if(!paper){ var q=String(it.q||"").trim(); if(q){ try{ var r=searchSemanticScholar(q); if(r&&r.length) paper=r[0]; }catch(e){} } } var label=String(it.q||it.doi||""); if(!paper||!paper.title){ out.notfound++; out.details.push("NF | "+label.substring(0,70)); Utilities.sleep(it.slow?1500:350); continue; } var ids=getExistingPaperIds(sheet), titles=getExistingTitles(sheet); if(ids.indexOf(paper.paperId)!==-1||titles.indexOf(normalizeTitle(paper.title))!==-1){ out.dup++; out.details.push("DUP | "+String(paper.title).substring(0,70)); Utilities.sleep(it.slow?1500:350); continue; } paper.source=it.source||"Manual"; paper.searchQuery="reading list import"; paper._forceTags=it.force||[]; paper.relevanceScore=scoreRelevance(paper); paper.relevanceTag=tagRelevance(paper.relevanceScore); if(tiers.indexOf(paper.relevanceTag)!==-1&&String(paper.abstract||"").length>=minLen){ try{ extractTableDataWithClaude([paper]); }catch(e){} } appendPapersToSheet(sheet,[paper]); out.added++; out.details.push("ADD "+paper.relevanceTag+" | "+String(paper.title).substring(0,60)); Utilities.sleep(it.slow?1500:350); } Logger.log(JSON.stringify(out)); return out; }

function dashDeleteRowsByTitle_(targets){ var ss=getOrCreateSpreadsheet(), sheet=getOrCreateSheet(ss); var last=sheet.getLastRow(); if(last<2) return 0; var titleColIdx=COLUMNS.indexOf("Title")+1; var tv=sheet.getRange(2,titleColIdx,last-1,1).getValues(); var norm=targets.map(function(t){return normalizeTitle(t);}); var del=[]; for(var i=0;i<tv.length;i++){ var nt=normalizeTitle(tv[i][0]); if(!nt) continue; for(var j=0;j<norm.length;j++){ if(norm[j]&&nt.indexOf(norm[j])===0){ del.push(i+2); break; } } } for(var k=del.length-1;k>=0;k--){ sheet.deleteRow(del[k]); } return del.length; }
