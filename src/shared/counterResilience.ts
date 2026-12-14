import { SKU_DISAMBIGUATION_THRESHOLD } from './toolsContract.ts';

export interface MinimalSkuForMatch {
  id: string;
  canonicalName: string;
  aliases: string[];
  baseUnit: string;
  unitMultipliers: Record<string, number>;
  unitPriceInr?: number | null;
}

export interface MinimalLocationForMatch {
  id: string;
  name: string;
  isDefault: boolean;
}

export interface ResolvedSkuCandidate {
  skuId: string;
  canonicalName: string;
  matchedAlias: string | null;
  confidence: number;
  baseUnit: string;
  unitMultipliers: Record<string, number>;
  unitPriceInr: number | null;
  resolvedUnit: string;
  resolvedMultiplier: number;
}

export interface SkuResolutionResult {
  query: string;
  normalizedQuery: string;
  requiresDisambiguation: boolean;
  selectedSku: ResolvedSkuCandidate | null;
  candidates: ResolvedSkuCandidate[];
}

const NOISE_FILLER_REGEX =
  /\b(bhaiya|bhaiyya|bhai|jara|zara|arey|arre|kaka|tai|dada|bhau|please|pls|plz|bro|ji|sahab|saab|shri|seth|yaar|yar|dekho|batao|bata|karo|kardo|kar|do|de|dena|deta|dya|lena|bhejo|dijiye|chahiye|hai|hain|ka|ki|ke|ko|me|mein|madhe|madhun|madhye|pasun|se|te|to|from|in|at|for|my|the|aani|ani|aur|or)\b/gi;

const DEVANAGARI_FILLER_REGEX =
  /(?<=^|\s)(?:भैया|जरा|अरे|काका|ताई|दादा|भाऊ|जी|साहब|साहेब|श्री|सेठ|कृपया|प्लीज|देखो|बताओ|बता|करो|कर|दो|दे|देना|देता|द्या|लेना|डालना|जोड़ना|भेजना|दीजिए|दीजिये|चाहिए|पाहिजे|आहे|आहेत|मध्ये|मधून|मधले|पासून|का|की|के|को|में|से|आणि|और)(?=\s|$)/gu;

const TOKEN_SYNONYMS: Record<string, string> = {
  // Marathi / Hindi spoken numbers -> digits
  ek: '1',
  एक: '1',
  don: '2',
  दोन: '2',
  दो: '2',
  teen: '3',
  तीन: '3',
  char: '4',
  chaar: '4',
  चार: '4',
  paach: '5',
  panch: '5',
  पाच: '5',
  पांच: '5',
  saha: '6',
  chhe: '6',
  सहा: '6',
  छह: '6',
  saat: '7',
  सात: '7',
  aath: '8',
  आठ: '8',
  nau: '9',
  nav: '9',
  नऊ: '9',
  नौ: '9',
  das: '10',
  daha: '10',
  दस: '10',
  दहा: '10',
  bees: '20',
  vis: '20',
  बीस: '20',
  वीस: '20',

  // Oil / Fortune variants across Hindi, Marathi, Hinglish
  tel: 'tel',
  tail: 'tel',
  thail: 'tel',
  thell: 'tel',
  teel: 'tel',
  oil: 'tel',
  तेल: 'tel',
  ऑइल: 'tel',
  गोडेतेल: 'tel',
  गोडतेल: 'tel',
  रिफाइंड: 'refined',
  रिफाईंड: 'refined',
  peela: 'peela',
  pila: 'peela',
  pivala: 'peela',
  pivla: 'peela',
  पिवला: 'peela',
  पिवळा: 'peela',
  पिवळे: 'peela',
  पीला: 'peela',
  forchun: 'fortune',
  farchun: 'fortune',
  farchoon: 'fortune',
  fortun: 'fortune',
  forchune: 'fortune',
  फॉर्च्यून: 'fortune',
  फॉर्चून: 'fortune',
  सनलाईट: 'sunlite',
  sunlight: 'sunlite',
  sunlite: 'sunlite',

  // Atta variants across Hindi, Marathi, Hinglish
  atta: 'atta',
  aata: 'atta',
  ata: 'atta',
  pith: 'atta',
  peeth: 'atta',
  kanik: 'atta',
  आटा: 'atta',
  पीठ: 'atta',
  कणिक: 'atta',
  गहू: 'gehu',
  गव्हाचे: 'gehu',
  gehu: 'gehu',
  aashirvad: 'aashirvaad',
  ashirvad: 'aashirvaad',
  ashirwaad: 'aashirvaad',
  ashirvaad: 'aashirvaad',
  ashirwad: 'aashirvaad',
  आशीर्वाद: 'aashirvaad',

  // Biscuit / Parle variants
  parle: 'parle',
  parley: 'parle',
  parleg: 'parle g',
  पार्ले: 'parle',
  पार्लेजी: 'parle g',
  biskut: 'biscuit',
  biskit: 'biscuit',
  बिस्किट: 'biscuit',
  chhota: 'chhota',
  chota: 'chhota',
  chotya: 'chhota',
  छोटा: 'chhota',
  छोटे: 'chhota',

  // Salt variants
  namak: 'salt',
  namuk: 'salt',
  नमक: 'salt',
  mith: 'salt',
  meeth: 'salt',
  मीठ: 'salt',
  solt: 'salt',
  salt: 'salt',
  टाटा: 'tata',
  tata: 'tata',

  // Rice / Dal / Sugar / Tea / Milk staples
  rice: 'chawal',
  chawal: 'chawal',
  chaval: 'chawal',
  chawla: 'chawal',
  चावल: 'chawal',
  tandul: 'chawal',
  tandool: 'chawal',
  तांदूळ: 'chawal',
  तंदूळ: 'chawal',
  basmati: 'basmati',
  basmathi: 'basmati',
  basmti: 'basmati',
  बासमती: 'basmati',
  daal: 'dal',
  dal: 'dal',
  डाळ: 'dal',
  दाल: 'dal',
  cheeni: 'sugar',
  chini: 'sugar',
  shakkar: 'sugar',
  sakhar: 'sugar',
  sugar: 'sugar',
  चीनी: 'sugar',
  साखर: 'sugar',
  doodh: 'milk',
  dudh: 'milk',
  milk: 'milk',
  दूध: 'milk',
  chai: 'tea',
  chaha: 'tea',
  tea: 'tea',
  चाय: 'tea',
  चहा: 'tea',
  gud: 'jaggery',
  gul: 'jaggery',
  गूळ: 'jaggery',
  गुड़: 'jaggery',
};

const UNIT_SYNONYM_MAP: Record<string, string[]> = {
  carton: ['carton', 'cartons', 'karton', 'kartoon', 'cartan', 'कार्टन', 'कार्टून'],
  peti: ['peti', 'petis', 'pethi', 'pethiya', 'payti', 'पेटी', 'पेट्या', 'पेटीया', 'khoka', 'खोका'],
  box: ['box', 'boxes', 'dabba', 'dabbe', 'डब्बा', 'बॉक्स', 'खोका'],
  bag: ['bag', 'bags', 'sack', 'बॅग', 'बैग', 'बोरी', 'bori', 'pishvi', 'पिशवी', 'थैली'],
  katta: ['katta', 'kattas', 'kate', 'goni', 'gony', 'कट्टा', 'कट्टे', 'गोणी', 'गoni'],
  pouch: ['pouch', 'pouches', 'paouch', 'pauch', 'पाऊच', 'पाउच', 'पॉउच'],
  pack: ['pack', 'packs', 'packet', 'packets', 'pudi', 'पॅक', 'पैक', 'पैकेट', 'पॅकेट', 'पुडी'],
  tin: ['tin', 'tins', 'dabba', 'पीपा', 'टिन', 'डबा'],
  kg: ['kg', 'kgs', 'kilo', 'kilos', 'किलो', 'किग्रा'],
  litre: ['l', 'ltr', 'litre', 'litres', 'liter', 'liters', 'लिटर', 'लीटर'],
};

const BRANCH_SYNONYMS: Array<{ canonicalTokens: string[]; spokenSynonyms: string[] }> = [
  {
    canonicalTokens: ['main', 'store', 'dukaan', 'shop', 'mukhya'],
    spokenSynonyms: [
      'main',
      'main store',
      'mainstore',
      'main shop',
      'main dukaan',
      'main dukan',
      'mukhya',
      'mukhya dukaan',
      'मेन',
      'मेन स्टोअर',
      'मेन स्टोर',
      'मुख्य',
      'मुख्य दुकान',
      'दुकानात',
      'दुकान',
    ],
  },
  {
    canonicalTokens: ['godown', 'warehouse', 'storage'],
    spokenSynonyms: [
      'godown',
      'go down',
      'godaam',
      'godam',
      'godawn',
      'gudam',
      'warehouse',
      'गोदाम',
      'गोडाऊन',
      'गोडाउन',
      'गुदाम',
    ],
  },
  {
    canonicalTokens: ['branch 2', 'branch2', 'second branch'],
    spokenSynonyms: [
      'branch 2',
      'branch2',
      'branch two',
      'b2',
      'dusri',
      'doosri',
      'dusri shakha',
      'dusri dukaan',
      'dusri branch',
      'दुसरी',
      'दुसरी शाखा',
      'ब्रांच 2',
      'शाखा 2',
      'शाखा २',
    ],
  },
];

function squeezeRepeatedLetters(token: string): string {
  // Compress noisy speech-elongations like "teeeel" -> "teel", "aaata" -> "ata"
  return token.replace(/([a-z])\1{2,}/g, '$1$1').replace(/^(.)\1+/, '$1');
}

export function normalizeSpokenQuery(raw: string): string {
  if (!raw) return '';
  let text = raw
    .normalize('NFKC')
    .replace(/['"`.,!?/\\()[\]{}:;|~@#$%^&*_+=-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  text = text.replace(DEVANAGARI_FILLER_REGEX, ' ').replace(NOISE_FILLER_REGEX, ' ');

  const rawTokens = text
    .toLowerCase()
    .split(/\s+/)
    .map((t) => squeezeRepeatedLetters(t.trim()))
    .filter(Boolean);

  const normalizedTokens: string[] = [];
  for (const tok of rawTokens) {
    const mapped = TOKEN_SYNONYMS[tok] ?? TOKEN_SYNONYMS[tok.replace(/(.)\1+/g, '$1')] ?? tok;
    for (const part of mapped.split(/\s+/)) {
      if (part) normalizedTokens.push(part);
    }
  }

  return normalizedTokens.join(' ').trim();
}

export function cleanPartyQuery(raw: string): string {
  return raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(
      /\b(ji|bhai|sahab|saab|shri|seth|ka|ki|ke|ko|se|kitna|kitni|udhaar|udhar|baaki|baki|pending|paisa|paise|hai|hain|batao|bata|reminder|bhejo|send|jaldi|plz|please)\b/gi,
      ' '
    )
    .replace(
      /(?:^|\s)(जी|भाई|साहेब|साहब|श्री|शेठ|का|की|के|को|से|कितना|कितनी|उधार|बाकी|है|हैं|बताओ|बता|रिमाइंडर|भेजो)(?=\s|$)/gu,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function diceBigramsScore(s1: string, s2: string): number {
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  if (s2.includes(s1) || s1.includes(s2)) {
    const ratio = Math.min(s1.length, s2.length) / Math.max(s1.length, s2.length);
    return Math.max(0.88, Math.min(0.97, 0.85 + ratio * 0.14));
  }
  const bigrams = (str: string) => {
    const set = new Map<string, number>();
    for (let i = 0; i < str.length - 1; i++) {
      const bg = str.slice(i, i + 2);
      set.set(bg, (set.get(bg) || 0) + 1);
    }
    return set;
  };
  const b1 = bigrams(s1);
  const b2 = bigrams(s2);
  let overlap = 0;
  for (const [k, v] of b1.entries()) {
    const v2 = b2.get(k);
    if (v2) overlap += Math.min(v, v2);
  }
  const total = Math.max(1, s1.length - 1 + (s2.length - 1));
  return (2 * overlap) / total;
}

export function diceSimilarity(a: string, b: string): number {
  const raw1 = a.toLowerCase().trim();
  const raw2 = b.toLowerCase().trim();
  if (!raw1 || !raw2) return 0;
  if (raw1 === raw2) return 1;

  const norm1 = normalizeSpokenQuery(a);
  const norm2 = normalizeSpokenQuery(b);

  if (norm1 && norm2 && norm1 === norm2) return 0.99;

  const rawScore = diceBigramsScore(raw1, raw2);
  const normScore = norm1 && norm2 ? diceBigramsScore(norm1, norm2) : 0;

  let tokenScore = 0;
  if (norm1 && norm2) {
    const t1 = Array.from(new Set(norm1.split(/\s+/).filter((t) => t.length >= 2)));
    const t2 = Array.from(new Set(norm2.split(/\s+/).filter((t) => t.length >= 2)));
    if (t1.length > 0 && t2.length > 0) {
      let matchedTokens = 0;
      for (const tok1 of t1) {
        let bestTok = 0;
        for (const tok2 of t2) {
          if (tok1 === tok2) {
            bestTok = 1;
            break;
          }
          const sim = diceBigramsScore(tok1, tok2);
          if (sim > bestTok) bestTok = sim;
        }
        if (bestTok >= 0.78) matchedTokens += bestTok;
      }
      const denom = Math.min(t1.length, t2.length);
      const coverage = matchedTokens / Math.max(1, denom);
      // Scale token match carefully: full token subset match gets high confidence (e.g., "peela tel" -> "peela tel" or "fortune tel" -> "Fortune Sunlite Refined Oil 1L")
      if (coverage >= 0.85) {
        tokenScore = Math.min(0.96, 0.84 + coverage * 0.11);
      } else {
        tokenScore = coverage * 0.78;
      }
    }
  }

  return Math.max(rawScore, normScore, tokenScore);
}

export function resolveUnitMultiplierPure(
  baseUnit: string,
  unitMultipliers: Record<string, number>,
  spokenUnit?: string | null
): { ok: true; unit: string; multiplier: number } | { ok: false; validUnits: string } {
  if (!spokenUnit || !spokenUnit.trim()) {
    return { ok: true, unit: baseUnit, multiplier: 1 };
  }
  const rawNorm = spokenUnit.trim().toLowerCase();
  const baseLower = baseUnit.toLowerCase();
  const validUnits = [baseUnit, ...Object.keys(unitMultipliers)].join(', ');

  const isSynonymMatch = (spoken: string, target: string): boolean => {
    const s = spoken.toLowerCase().trim();
    const t = target.toLowerCase().trim();
    if (s === t || s === `${t}s` || `${s}s` === t) return true;
    for (const [canon, aliases] of Object.entries(UNIT_SYNONYM_MAP)) {
      const targetInGroup = t === canon || aliases.includes(t);
      const spokenInGroup = s === canon || aliases.includes(s);
      if (targetInGroup && spokenInGroup) return true;
    }
    return false;
  };

  if (isSynonymMatch(rawNorm, baseLower)) {
    return { ok: true, unit: baseUnit, multiplier: 1 };
  }

  for (const [k, mult] of Object.entries(unitMultipliers)) {
    if (isSynonymMatch(rawNorm, k)) {
      return { ok: true, unit: k, multiplier: Number(mult) };
    }
  }

  return { ok: false, validUnits };
}

export function resolveSkuCandidates(
  skus: MinimalSkuForMatch[],
  spokenQuery: string,
  spokenUnit?: string | null,
  limit = 5
): SkuResolutionResult {
  const normalizedQuery = normalizeSpokenQuery(spokenQuery);
  const lim = Math.max(1, Math.min(10, limit));

  const scored: ResolvedSkuCandidate[] = skus
    .map((sku) => {
      const names = [sku.canonicalName, ...(sku.aliases || [])];
      let bestScore = 0;
      let matchedAlias: string | null = null;
      for (const candidate of names) {
        const s = diceSimilarity(spokenQuery, candidate);
        if (s > bestScore) {
          bestScore = s;
          matchedAlias = candidate;
        }
      }

      // Phonetic / Kirana cross-token & typo-tolerant boost against combined SKU corpus (name + aliases)
      if (normalizedQuery) {
        const COMMAND_NOISE = new Set([
          'godown', 'godaam', 'godam', 'गोदाम', 'गोडाऊन', 'गोडाउन', 'main', 'store', 'dukaan', 'dukan',
          'branch', 'shakha', 'dusri', 'doosri', 'ब्रांच', 'शाखा', 'दुसरी', 'मेन', 'मुख्य', 'दुकान',
          'peti', 'carton', 'box', 'bag', 'katta', 'pouch', 'pack', 'tin', 'kg', 'kilo', 'litre', 'liter',
          'पेटी', 'पेट्या', 'कार्टन', 'कट्टा', 'कट्टे', 'गोणी', 'बॅग', 'बैग', 'पाऊच', 'पैक', 'पॅक', 'किलो',
          'add', 'plus', 'restock', 'deduct', 'sold', 'sale', 'transfer', 'shift', 'move', 'send',
          'jod', 'joda', 'badha', 'bech', 'vikri', 'kam', 'kami', 'ghata', 'bhej', 'halav', 'la', 'madhun',
          'जोड़', 'जोडा', 'बढ़ा', 'वाढवा', 'बेच', 'कमी', 'घटा', 'ट्रांसफर', 'ट्रान्सफर', 'पाठवा', 'हलवा', 'ला', 'मधून',
        ]);
        const rawQueryTokens = normalizedQuery.split(/\s+/).filter((t) => t.length >= 2);
        const nonNoiseTokens = rawQueryTokens.filter((t) => !/^\d+$/.test(t) && !COMMAND_NOISE.has(t));
        const queryTokens = nonNoiseTokens.length > 0 ? nonNoiseTokens : rawQueryTokens;
        const corpusNorm = normalizeSpokenQuery([sku.canonicalName, ...(sku.aliases || [])].join(' '));
        const corpusTokens = new Set(corpusNorm.split(/\s+/).filter(Boolean));
        if (queryTokens.length > 0 && corpusTokens.size > 0) {
          let hits = 0;
          for (const qt of queryTokens) {
            if (corpusTokens.has(qt)) {
              hits += 1;
            } else {
              let bestTokHit = 0;
              for (const ct of corpusTokens) {
                if (ct.includes(qt) || qt.includes(ct)) {
                  bestTokHit = Math.max(bestTokHit, 0.9);
                  continue;
                }
                if (diceBigramsScore(qt, ct) >= 0.72) {
                  bestTokHit = Math.max(bestTokHit, 0.88);
                  continue;
                }
                if (qt.length >= 4 && ct.length >= 4 && Math.abs(qt.length - ct.length) <= 2) {
                  let m = qt.length;
                  let n = ct.length;
                  const row = Array.from({ length: n + 1 }, (_, k) => k);
                  for (let i = 1; i <= m; i++) {
                    let prev = row[0];
                    row[0] = i;
                    for (let j = 1; j <= n; j++) {
                      const tmp = row[j];
                      row[j] = qt[i - 1] === ct[j - 1] ? prev : 1 + Math.min(prev, row[j], row[j - 1]);
                      prev = tmp;
                    }
                  }
                  const dist = row[n];
                  const maxAllowed = Math.max(m, n) >= 7 ? 2 : 1;
                  if (dist <= maxAllowed) {
                    bestTokHit = Math.max(bestTokHit, 0.85);
                  }
                }
              }
              hits += bestTokHit;
            }
          }
          const combinedScore = hits / queryTokens.length;
          if (combinedScore >= 0.72 && combinedScore * 0.94 > bestScore) {
            bestScore = Math.min(0.95, combinedScore * 0.94);
            matchedAlias = matchedAlias || sku.canonicalName;
          }
        }
      }

      const mults = sku.unitMultipliers || {};
      const unitCheck = resolveUnitMultiplierPure(sku.baseUnit, mults, spokenUnit);
      const resolvedUnit = unitCheck.ok ? unitCheck.unit : sku.baseUnit;
      const resolvedMultiplier = unitCheck.ok ? unitCheck.multiplier : 1;

      return {
        skuId: sku.id,
        canonicalName: sku.canonicalName,
        matchedAlias,
        confidence: Number(bestScore.toFixed(3)),
        baseUnit: sku.baseUnit,
        unitMultipliers: mults,
        unitPriceInr: typeof sku.unitPriceInr === 'number' ? sku.unitPriceInr : null,
        resolvedUnit,
        resolvedMultiplier,
      };
    })
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, lim);

  if (scored.length === 0 || scored[0].confidence < 0.35) {
    return {
      query: spokenQuery,
      normalizedQuery,
      requiresDisambiguation: true,
      selectedSku: null,
      candidates: scored,
    };
  }

  const top = scored[0];
  const closeRunnerUp = scored.length > 1 && top.confidence - scored[1].confidence < 0.12;
  const requiresDisambiguation = top.confidence < SKU_DISAMBIGUATION_THRESHOLD || closeRunnerUp;

  return {
    query: spokenQuery,
    normalizedQuery,
    requiresDisambiguation,
    selectedSku: requiresDisambiguation ? null : top,
    candidates: scored,
  };
}

export function resolveBranchPure(
  locations: MinimalLocationForMatch[],
  idOrName?: string | null
): MinimalLocationForMatch | null {
  const raw = String(idOrName || '').trim();
  if (!raw || locations.length === 0) return null;

  const exactId = locations.find((l) => l.id === raw);
  if (exactId) return exactId;

  const compact = raw.toLowerCase().replace(/[\s_-]+/g, '');
  const exactName = locations.find((l) => l.name.toLowerCase().replace(/[\s_-]+/g, '') === compact);
  if (exactName) return exactName;

  const lower = raw.toLowerCase();
  const substr = locations.find(
    (l) => l.name.toLowerCase().includes(lower) || lower.includes(l.name.toLowerCase())
  );
  if (substr) return substr;

  const normalized = normalizeSpokenQuery(raw);
  const candidates = new Set<string>([lower, normalized]);

  for (const group of BRANCH_SYNONYMS) {
    const hitsSyn = group.spokenSynonyms.some(
      (s) => lower === s || normalized === s || lower.includes(s) || normalized.includes(s)
    );
    if (hitsSyn) {
      const locMatch = locations.find((l) => {
        const ln = l.name.toLowerCase();
        return group.canonicalTokens.some((ct) => ln.includes(ct)) || (group.canonicalTokens.includes('main') && l.isDefault);
      });
      if (locMatch) return locMatch;
    }
  }

  // Fallback Dice match against location names
  let best: MinimalLocationForMatch | null = null;
  let bestScore = 0;
  for (const loc of locations) {
    for (const c of candidates) {
      const score = diceBigramsScore(c, loc.name.toLowerCase());
      if (score > bestScore) {
        bestScore = score;
        best = loc;
      }
    }
  }
  return bestScore >= 0.7 ? best : null;
}

export interface TransferBalanceOption {
  locationId: string;
  locationName: string;
  availableBaseQty: number;
  canFulfillFullRequest: boolean;
}

export interface TransferPreview {
  valid: boolean;
  sameBranch: boolean;
  unitOk: boolean;
  resolvedUnit: string;
  multiplier: number;
  baseDelta: number;
  srcBefore: number;
  srcAfter: number;
  dstBefore: number;
  dstAfter: number;
  totalBeforeAcrossBranches: number;
  totalAfterAcrossBranches: number;
  conservationOk: boolean;
  insufficientStock: boolean;
  alternatives: TransferBalanceOption[];
}

export function computeTransferPreview(
  sku: MinimalSkuForMatch,
  locations: MinimalLocationForMatch[],
  balancesByLocationId: Map<string, number>,
  srcLocId: string,
  dstLocId: string,
  qty: number,
  spokenUnit?: string | null
): TransferPreview {
  const unitCheck = resolveUnitMultiplierPure(sku.baseUnit, sku.unitMultipliers || {}, spokenUnit);
  const resolvedUnit = unitCheck.ok ? unitCheck.unit : sku.baseUnit;
  const multiplier = unitCheck.ok ? unitCheck.multiplier : 1;
  const safeQty = Number.isFinite(qty) && qty > 0 ? qty : 0;
  const baseDelta = safeQty * multiplier;
  const sameBranch = Boolean(srcLocId && dstLocId && srcLocId === dstLocId);

  const srcBefore = balancesByLocationId.get(srcLocId) ?? 0;
  const dstBefore = balancesByLocationId.get(dstLocId) ?? 0;
  const totalBeforeAcrossBranches = locations.reduce(
    (sum, loc) => sum + (balancesByLocationId.get(loc.id) ?? 0),
    0
  );

  const insufficientStock = baseDelta <= 0 || srcBefore < baseDelta;
  const canApply = unitCheck.ok && !sameBranch && baseDelta > 0 && !insufficientStock;

  const srcAfter = canApply ? srcBefore - baseDelta : srcBefore;
  const dstAfter = canApply ? dstBefore + baseDelta : dstBefore;
  const totalAfterAcrossBranches = totalBeforeAcrossBranches;
  const conservationOk = srcBefore + dstBefore === srcAfter + dstAfter;

  const alternatives: TransferBalanceOption[] = locations
    .filter((l) => l.id !== srcLocId && l.id !== dstLocId)
    .map((l) => {
      const avail = balancesByLocationId.get(l.id) ?? 0;
      return {
        locationId: l.id,
        locationName: l.name,
        availableBaseQty: avail,
        canFulfillFullRequest: baseDelta > 0 && avail >= baseDelta,
      };
    })
    .sort((a, b) => b.availableBaseQty - a.availableBaseQty);

  return {
    valid: canApply,
    sameBranch,
    unitOk: unitCheck.ok,
    resolvedUnit,
    multiplier,
    baseDelta,
    srcBefore,
    srcAfter,
    dstBefore,
    dstAfter,
    totalBeforeAcrossBranches,
    totalAfterAcrossBranches,
    conservationOk,
    insufficientStock,
    alternatives,
  };
}
