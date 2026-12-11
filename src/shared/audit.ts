// Profile Audit rule engine. Pure + erasable types only (unit-tested with node --test).
// Rules mirror Gtrik iT Checker's audit (see docs/FEATURES.md §5) backed by Adobe's
// contributor metadata guidance: ~70-char titles, max 49 keywords, brand/famous-name
// prohibition, accurate category/keywords, generative-AI checkmark disclosure.
// Metadata-level only: image content (logos, faces, rights, quality) still needs a human eye.
import type { Asset, AuditIssue, AuditProfile, AuditReport, AuditSeverity, AssetSource } from './types.ts';
import { csvEscape } from './logic.ts';

export interface AuditProfileLike {
  id?: string;
  label: string;
  creatorId: string;
  allAiMade: boolean;
}

const STOPWORDS = new Set([
  'with', 'and', 'the', 'for', 'from', 'featuring', 'various', 'different', 'vector', 'illustration',
  'illustrations', 'set', 'collection', 'design', 'graphic', 'graphics', 'elements', 'element',
  'background', 'white', 'black', 'hand', 'drawn', 'line', 'style', 'isolated', 'simple', 'flat',
  'minimal', 'minimalist', 'art', 'drawing', 'of', 'on', 'in', 'a', 'an', 'into', 'series',
]);

// Curated brand / famous-name check list. Edit freely — matched on word boundaries in title+keywords.
export const BRAND_WORDS: string[] = [
  'adobe', 'photoshop', 'illustrator', 'lightroom', 'disney', 'mickey mouse', 'disneyland', 'pixar',
  'nike', 'adidas', 'puma', 'reebok', 'apple', 'iphone', 'samsung', 'google', 'microsoft', 'facebook',
  'instagram', 'twitter', 'tiktok', 'youtube', 'amazon', 'netflix', 'spotify', 'coca cola', 'coca-cola',
  'pepsi', 'mcdonalds', "mcdonald's", 'starbucks', 'lego', 'barbie', 'pokemon', 'harry potter',
  'marvel', 'batman', 'superman', 'spider-man', 'spiderman', 'deadpool', 'iron man', 'hulk',
  'taylor swift', 'beyonce', 'cristiano ronaldo', 'messi', 'donald trump', 'einstein',
  'gucci', 'louis vuitton', 'prada', 'chanel', 'rolex', 'ferrari', 'lamborghini', 'toyota', 'bmw',
  'mercedes', 'audi', 'volkswagen', 'sony', 'nintendo', 'playstation', 'xbox', 'roblox', 'minecraft',
  // Artist names & agencies — Adobe prohibits these in GenAI prompts, titles and keywords.
  'picasso', 'van gogh', 'monet', 'andy warhol', 'salvador dali', 'banksy', 'hokusai', 'fbi', 'cia',
];

export const RULE_DESCRIPTIONS: Record<string, { label: string; description: string }> = {
  'ai-mark-missing': { label: 'No AI mark', description: 'This profile is marked AI-made, but the file has no "Created using generative AI tools" checkmark.' },
  'title-empty': { label: 'Empty title', description: 'Every file needs an accurate title that describes its subject and setting.' },
  'title-very-short': { label: 'Title very short', description: 'Describe the subject and setting — a few words is rarely enough for search.' },
  'title-too-long': { label: 'Title over ~70 characters', description: 'Shorten titles — Adobe recommends ~70 characters.' },
  'title-all-caps': { label: 'Title in ALL CAPS', description: 'Write titles in normal sentence case, not all caps.' },
  'title-duplicate': { label: 'Duplicate title', description: 'Titles should mirror this file only — another file already uses this title.' },
  'title-brand': { label: 'Brand / famous name in title', description: 'Logos, brands, company and famous-person names cannot be used in titles or keywords.' },
  'title-prompt-trace': { label: 'Prompt / camera / file trace in title', description: 'Remove prompt text, camera/file names, dimensions and dates from titles.' },
  'title-stuffed': { label: 'Keyword-stuffed title', description: 'Titles should read like titles, not keyword lists.' },
  'keywords-none': { label: 'No keywords', description: 'Add keywords that accurately describe this file.' },
  'keywords-few': { label: 'Few keywords (<10)', description: 'More relevant keywords (up to 49) help buyers find this file.' },
  'keywords-too-many': { label: 'Too many keywords (>49)', description: 'Adobe allows up to 49 keywords per file.' },
  'keywords-duplicate': { label: 'Duplicate keywords', description: 'Each keyword should appear once — duplicates waste one of your 49 slots.' },
  'keywords-brand': { label: 'Brand / famous name in keywords', description: 'Logos, brands, company and famous-person names cannot be used in titles or keywords.' },
  'keywords-irrelevant': { label: 'Keywords irrelevant to title', description: 'Keywords must describe this file — irrelevant keywords are a spam signal.' },
  'keywords-top10': { label: 'Title words missing from top-10 keywords', description: 'Put the most important title words among the first 10 keywords.' },
  'ai-editorial': { label: 'AI content as Editorial', description: 'Generative AI content cannot be submitted as Illustrative Editorial.' },
  'title-similar': { label: 'Very similar title', description: 'Multiple versions from the same prompt can be refused as spam — vary the concept and title.' },
  'type-possible-mismatch': { label: 'Possible content-type mismatch', description: 'Title/keywords claim a different content type than the submitted type — verify visually (Adobe: type must match visual characteristics).' },
  'release-possible': { label: 'Possible release needed', description: 'Content may depict a person/property but has no release on file — verify by eye; AI content may use the "People and Property are fictional" checkbox.' },
  'category-empty': { label: 'Empty category', description: 'Choose the category that best matches this file.' },
  'category-possible-mismatch': { label: 'Possible category mismatch', description: 'Title/keywords suggest a different category — shown as "possible", final check is by eye.' },
};

function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[a-z][a-z0-9'-]*/g) ?? [];
}

function coreTitleWords(title: string): string[] {
  const seen = new Set<string>();
  const words: string[] = [];
  for (const w of tokenize(title)) {
    if (w.length >= 4 && !STOPWORDS.has(w) && !seen.has(w)) {
      seen.add(w);
      words.push(w);
    }
  }
  return words;
}

function findBrand(text: string): string | null {
  const lower = ` ${text.toLowerCase()} `;
  for (const brand of BRAND_WORDS) {
    const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(lower)) return brand;
  }
  return null;
}

// Adobe: titles must describe the subject only — no "generative AI", tool names, prompt
// parameters, camera/file info or dates in titles.
const PROMPT_TRACE =
  /\b(generative\s*ai|ai[-\s]?generated|midjourney|stable\s*diffusion|dall-e|generated\s+with|prompt|img_\d+|\.(jpe?g|png|eps|ai|svg|psd)\b|\d{3,4}x\d{3,4}\b|\d{4}-\d{2}-\d{2}\b|--ar\b|--v\s?\d|seed\s*\d+)/i;

// Category topic hints for the "possible mismatch" heuristic (specific categories only).
const CATEGORY_HINTS: Record<string, string[]> = {
  'Plants and Flowers': ['plant', 'flower', 'leaf', 'botanical', 'tree', 'floral', 'garden', 'branch', 'wildflower', 'foliage'],
  Animals: ['animal', 'cat', 'dog', 'bird', 'butterfly', 'horse', 'fish', 'wildlife', 'insect', 'bee'],
  Food: ['food', 'pasta', 'tomato', 'recipe', 'cooking', 'cuisine', 'vegetable', 'fruit', 'dessert', 'coffee'],
  Travel: ['travel', 'vacation', 'tourism', 'journey', 'holiday', 'adventure', 'destination', 'beach resort'],
  Science: ['science', 'laboratory', 'anatomy', 'chemistry', 'research', 'experiment', 'microscope'],
  Technology: ['technology', 'computer', 'software', 'digital', 'electronic', 'gadget', 'device'],
  Business: ['business', 'office', 'finance', 'money', 'marketing', 'corporate', 'banking'],
  Sports: ['sport', 'fitness', 'exercise', 'yoga', 'running', 'athlete', 'gym'],
  'Culture and Religion': ['religion', 'culture', 'festival', 'tradition', 'temple', 'mosque', 'church', 'ritual'],
};

function hintScore(hints: string[], tokens: Set<string>, joined: string): number {
  let score = 0;
  for (const h of hints) {
    if (h.includes(' ')) {
      if (joined.includes(h)) score++;
    } else if (tokens.has(h)) score++;
  }
  return score;
}

export function auditAsset(
  asset: Asset,
  profile: AuditProfileLike,
  titleCounts: Map<string, number>,
): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const add = (ruleId: string, severity: AuditSeverity, area: AuditIssue['area'], message: string) => {
    issues.push({ assetId: asset.id, ruleId, label: RULE_DESCRIPTIONS[ruleId]?.label ?? ruleId, area, severity, message });
  };

  // --- AI mark / editorial ---
  if (asset.isGenerativeAi === true && asset.isEditorial === true) {
    add('ai-editorial', 'high', 'ai', 'Generative AI content cannot be submitted as Illustrative Editorial.');
  }
  if (profile.allAiMade && asset.isGenerativeAi !== true) {
    add(
      'ai-mark-missing',
      'high',
      'ai',
      'No AI mark on this AI-made file — add the "Created using generative AI tools" checkmark.',
    );
  }

  // --- Title ---
  const title = asset.title.trim();
  const titleBrand = findBrand(title);
  if (titleBrand) {
    add('title-brand', 'high', 'title', `Title contains brand/famous name "${titleBrand}" — Adobe prohibits brands and famous names in titles/keywords.`);
  }
  if (!title) {
    add('title-empty', 'high', 'title', 'Title is empty.');
  } else {
    if (title.length < 15) add('title-very-short', 'low', 'title', `Title is only ${title.length} characters — describe the subject and setting.`);
    if (title.length > 70) add('title-too-long', 'low', 'title', `Title is ${title.length} characters — Adobe recommends ~70; longer titles may be auto-trimmed.`);
    const letters = title.replace(/[^A-Za-z]/g, '');
    if (letters.length >= 8) {
      const upper = letters.replace(/[^A-Z]/g, '').length;
      if (upper / letters.length > 0.8) add('title-all-caps', 'low', 'title', 'Title is in ALL CAPS — use normal sentence case.');
    }
    const normalized = title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (normalized && (titleCounts.get(normalized) ?? 0) > 1) {
      add('title-duplicate', 'medium', 'title', 'Another file in this portfolio uses the same title.');
    }
    if (PROMPT_TRACE.test(title)) {
      add(
        'title-prompt-trace',
        'medium',
        'title',
        'Title contains prompt/tool text (e.g. "generative AI", tool names or parameters), camera/file info or a date — describe the subject only.',
      );
    }
    const commas = (title.match(/,/g) ?? []).length;
    const wordCount = tokenize(title).length;
    if (commas >= 3) {
      add('title-stuffed', 'medium', 'title', 'Title has many commas — it looks like keyword stuffing.');
    } else if (wordCount > 16) {
      add('title-stuffed', 'medium', 'title', 'Title is very long like a keyword list — shorten it to a real title.');
    }
  }

  // --- Keywords ---
  const keywords = asset.keywords.map((k) => k.trim()).filter(Boolean);
  const kwBrand = findBrand(keywords.join(' '));
  if (kwBrand) {
    add('keywords-brand', 'high', 'keywords', `Keywords contain brand/famous name "${kwBrand}" — Adobe prohibits brands and famous names in titles/keywords.`);
  }
  if (keywords.length === 0) {
    add('keywords-none', 'medium', 'keywords', 'No keywords. Add accurate keywords that describe this file.');
  } else {
    if (keywords.length < 10) add('keywords-few', 'low', 'keywords', `Only ${keywords.length} keywords — use more relevant keywords (up to 49).`);
    if (keywords.length > 49) add('keywords-too-many', 'low', 'keywords', `${keywords.length} keywords — Adobe allows up to 49.`);
    const seen = new Set<string>();
    let hasDup = false;
    for (const k of keywords) {
      const n = k.toLowerCase();
      if (seen.has(n)) hasDup = true;
      seen.add(n);
    }
    if (hasDup) add('keywords-duplicate', 'medium', 'keywords', 'Duplicate keywords found — each keyword should appear once.');
  }

  const core = coreTitleWords(title);
  if (core.length > 0 && keywords.length > 0) {
    const allTokens = new Set(keywords.flatMap((k) => tokenize(k)));
    const top10Tokens = new Set(keywords.slice(0, 10).flatMap((k) => tokenize(k)));
    const inAll = core.some((w) => allTokens.has(w));
    const inTop10 = core.some((w) => top10Tokens.has(w));
    if (!inAll) {
      add('keywords-irrelevant', 'medium', 'keywords', "None of the title's core words appear in the keywords — the keywords may be irrelevant to this file.");
    } else if (!inTop10) {
      add('keywords-top10', 'low', 'keywords', "The title's core words are not in the first 10 keywords — Adobe says the first 10 matter most in search.");
    }
  }

  // --- Content type vs title claim (Adobe GenAI rule: type must match visual characteristics) ---
  const titleTokens = new Set(tokenize(title));
  const claimedType = titleTokens.has('vector')
    ? 'vector'
    : titleTokens.has('photograph') || titleTokens.has('photo')
      ? 'photo'
      : titleTokens.has('illustration') || titleTokens.has('illustrations')
        ? 'illustration'
        : null;
  const media = asset.mediaType.toLowerCase();
  if (
    claimedType &&
    ((claimedType === 'vector' && media === 'photo') ||
      (claimedType === 'photo' && (media === 'vector' || media === 'illustration')) ||
      (claimedType === 'illustration' && media === 'photo'))
  ) {
    add(
      'type-possible-mismatch',
      'low',
      'category',
      `Title suggests "${claimedType}" but the submitted type is ${asset.mediaType} — Adobe requires the type to match the visual characteristics. Verify by eye.`,
    );
  }

  // --- Releases (metadata hint only — recognizability needs a human eye) ---
  if (asset.hasReleases === false) {
    const joinedTokens = new Set([...titleTokens, ...keywords.flatMap((k) => tokenize(k))]);
    const personHints = ['portrait', 'woman', 'man', 'girl', 'boy', 'baby', 'child', 'children', 'person', 'people', 'couple', 'family', 'wedding'];
    const propertyHints = ['landmark', 'building', 'house', 'temple', 'castle', 'church', 'mosque', 'property', 'architecture'];
    const needsPerson = personHints.some((h) => joinedTokens.has(h));
    const needsProperty = propertyHints.some((h) => joinedTokens.has(h));
    if (needsPerson || needsProperty) {
      add(
        'release-possible',
        'low',
        'releases',
        asset.isGenerativeAi === true
          ? 'Depicts a person/property but no release is on file — upload a release, or use the "People and Property are fictional" checkbox if fully generated.'
          : 'Depicts a person/property but no release is on file — a model/property release may be required. Verify by eye.',
      );
    }
  }

  // --- Category ---
  if (!asset.categoryName) {
    add('category-empty', 'medium', 'category', 'No category selected.');
  } else if (CATEGORY_HINTS[asset.categoryName]) {
    const tokens = new Set([...core, ...keywords.flatMap((k) => tokenize(k))]);
    const joined = `${title} ${keywords.join(' ')}`.toLowerCase();
    const ownScore = hintScore(CATEGORY_HINTS[asset.categoryName], tokens, joined);
    let bestCategory: string | null = null;
    let bestScore = 0;
    for (const [cat, hints] of Object.entries(CATEGORY_HINTS)) {
      if (cat === asset.categoryName) continue;
      const s = hintScore(hints, tokens, joined);
      if (s > bestScore) {
        bestScore = s;
        bestCategory = cat;
      }
    }
    if (bestCategory && bestScore >= 2 && ownScore === 0) {
      add(
        'category-possible-mismatch',
        'low',
        'category',
        `Possible category mismatch — looks like ${bestCategory}, but category is "${asset.categoryName}". Please verify by eye.`,
      );
    }
  }

  return issues;
}

export function buildAuditReport(
  profile: AuditProfileLike,
  assets: Asset[],
  source: AssetSource,
  scannedAt: string = new Date().toISOString(),
): AuditReport {
  const titleCounts = new Map<string, number>();
  for (const a of assets) {
    const n = a.title.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (n) titleCounts.set(n, (titleCounts.get(n) ?? 0) + 1);
  }

  const issues: AuditIssue[] = [];
  for (const asset of assets) issues.push(...auditAsset(asset, profile, titleCounts));

  // Adobe spam rule: multiple versions/iterations from the same prompt can be refused.
  // Flag near-duplicate titles (Jaccard >= 0.85 on title tokens), keeping the first occurrence clean.
  if (assets.length <= 800) {
    const tokenSets = assets.map((a) => new Set(tokenize(a.title).filter((w) => w.length >= 3)));
    for (let i = 1; i < assets.length; i++) {
      const a = tokenSets[i];
      if (a.size === 0) continue;
      for (let j = 0; j < i; j++) {
        const b = tokenSets[j];
        if (b.size === 0) continue;
        if (Math.min(a.size, b.size) / Math.max(a.size, b.size) < 0.85) continue;
        let intersection = 0;
        for (const t of a) if (b.has(t)) intersection++;
        const union = a.size + b.size - intersection;
        if (union > 0 && intersection / union >= 0.85) {
          issues.push({
            assetId: assets[i].id,
            ruleId: 'title-similar',
            label: RULE_DESCRIPTIONS['title-similar'].label,
            area: 'title',
            severity: 'medium',
            message: 'Title is very similar to another file in this portfolio — multiple versions from one prompt can be refused as spam.',
          });
          break;
        }
      }
    }
  }

  const filesWith = (pred: (i: AuditIssue) => boolean) => new Set(issues.filter(pred).map((i) => i.assetId)).size;
  const highCount = issues.filter((i) => i.severity === 'high').length;
  const mediumCount = issues.filter((i) => i.severity === 'medium').length;
  const lowCount = issues.filter((i) => i.severity === 'low').length;
  const grade: AuditReport['grade'] = highCount > 0 ? 'high' : mediumCount > 0 ? 'medium' : lowCount > 0 ? 'low' : 'safe';

  return {
    profileId: profile.id ?? '',
    label: profile.label,
    creatorId: profile.creatorId,
    creatorName: assets[0]?.creatorName ?? '',
    scannedAt,
    source,
    totalFiles: assets.length,
    aiPresent: assets.filter((a) => a.isGenerativeAi === true).length,
    noAiMark: profile.allAiMade ? assets.filter((a) => a.isGenerativeAi !== true).length : 0,
    filesWithProblems: new Set(issues.map((i) => i.assetId)).size,
    titleProblemFiles: filesWith((i) => i.area === 'title'),
    keywordProblemFiles: filesWith((i) => i.area === 'keywords'),
    categorySuspects: filesWith((i) => i.area === 'category'),
    totalDownloads: assets.reduce((s, a) => s + (a.downloads ?? 0), 0),
    highCount,
    mediumCount,
    lowCount,
    grade,
    issues,
  };
}

export function issuesByAssetId(report: AuditReport): Map<string, AuditIssue[]> {
  const map = new Map<string, AuditIssue[]>();
  for (const issue of report.issues) {
    const list = map.get(issue.assetId) ?? [];
    list.push(issue);
    map.set(issue.assetId, list);
  }
  return map;
}

// One row per audited file (problems column lists every issue on that file).
export function buildAuditFilesCsv(assets: Asset[], issues: AuditIssue[]): string {
  const byId = new Map<string, AuditIssue[]>();
  for (const i of issues) {
    const list = byId.get(i.assetId) ?? [];
    list.push(i);
    byId.set(i.assetId, list);
  }
  const header = 'ID,Title,Type,Category,Keywords,Creator,Creator ID,Downloads,AI Mark,Problems,Adobe URL';
  const lines = assets.map((a) => {
    const problems = (byId.get(a.id) ?? []).map((i) => `[${i.severity}] ${i.message}`).join(' | ');
    return [
      a.id,
      csvEscape(a.title),
      csvEscape(a.mediaType),
      csvEscape(a.categoryName ?? ''),
      csvEscape(String(a.keywords.length)),
      csvEscape(a.creatorName),
      csvEscape(a.creatorId),
      csvEscape(a.downloads ?? ''),
      csvEscape(a.isGenerativeAi === true ? 'Yes' : a.isGenerativeAi === false ? 'No' : ''),
      csvEscape(problems),
      csvEscape(a.url),
    ].join(',');
  });
  return [header, ...lines].join('\n');
}

// One row per issue (a file with 2 problems appears twice).
export function buildAuditIssuesCsv(report: AuditReport, assets: Asset[]): string {
  const assetById = new Map(assets.map((a) => [a.id, a]));
  const header = 'Profile,Creator ID,Creator,Asset ID,Title,Area,Severity,Rule,Message,Adobe URL';
  const lines = report.issues.map((i) => {
    const a = assetById.get(i.assetId);
    return [
      csvEscape(report.label),
      csvEscape(report.creatorId),
      csvEscape(a?.creatorName ?? report.creatorName),
      csvEscape(i.assetId),
      csvEscape(a?.title ?? ''),
      csvEscape(i.area),
      csvEscape(i.severity),
      csvEscape(i.label),
      csvEscape(i.message),
      csvEscape(a?.url ?? ''),
    ].join(',');
  });
  return [header, ...lines].join('\n');
}
