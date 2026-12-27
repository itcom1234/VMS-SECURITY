import { MARKINGS, UPPER_COLORS } from './search-query';

export type ColorName = (typeof UPPER_COLORS)[number];

export type ParsedIntent = {
  raw: string;
  understood: boolean;
  leftover: string[];
  hasHat?: boolean;
  upperColors: string[];
  hatColors: string[];
  markings: string[];
  summary: string;
};

const COLOR_ALIASES: Record<string, ColorName> = {
  black: 'black',
  hitam: 'black',
  white: 'white',
  putih: 'white',
  gray: 'gray',
  grey: 'gray',
  abu: 'gray',
  'abu-abu': 'gray',
  abuaabu: 'gray',
  red: 'red',
  merah: 'red',
  orange: 'orange',
  oranye: 'orange',
  jingga: 'orange',
  yellow: 'yellow',
  kuning: 'yellow',
  green: 'green',
  hijau: 'green',
  blue: 'blue',
  biru: 'blue',
  brown: 'brown',
  cokelat: 'brown',
  coklat: 'brown',
};

const HAT_WORDS = new Set([
  'topi',
  'hat',
  'hats',
  'cap',
  'caps',
  'helm',
  'helmet',
  'helmets',
  'pecis',
  'peci',
]);

const CLOTHING_WORDS = new Set([
  'baju',
  'kaos',
  'kaus',
  'kemeja',
  'shirt',
  'shirts',
  'jaket',
  'jacket',
  'jackets',
  'atasan',
  'upper',
  'pakaian',
  'clothes',
  'clothing',
]);

const BACKPACK_WORDS = new Set([
  'backpack',
  'backpacks',
  'ransel',
  'tas',
  'bag',
  'bags',
]);

const HIVIS_WORDS = new Set(['hivis', 'rompi', 'vest', 'vests']);

const DARK_WORDS = new Set(['gelap', 'dark']);
const LIGHT_WORDS = new Set(['terang', 'light']);

const NEGATION = new Set([
  'tanpa',
  'tidak',
  'bukan',
  'no',
  'without',
  'not',
  'non',
]);

const FILLERS = new Set([
  'pake',
  'pakai',
  'memakai',
  'make',
  'yang',
  'yg',
  'dengan',
  'dan',
  'atau',
  'orang',
  'seseorang',
  'wearing',
  'wear',
  'with',
  'a',
  'an',
  'the',
  'and',
  'or',
  'in',
  'of',
  'person',
  'people',
  'cari',
  'carikan',
  'lihat',
  'show',
  'find',
  'search',
  'rekaman',
  'clip',
  'clips',
  'ada',
  'di',
  'ke',
  'dari',
  'untuk',
  'si',
  'dong',
  'please',
  'tolong',
  'semua',
  'all',
  'cuplikan',
  'yangpakai',
]);

const PHRASE_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bhi[\s-]?vis(?:ibility)?\b/g, ' hivis '],
  [/\bhigh[\s-]?vis(?:ibility)?\b/g, ' hivis '],
  [/\bsafety\s+vests?\b/g, ' hivis '],
  [/\brompi\s+(?:keselamatan|proyek|oranye|orange|kuning|yellow)\b/g, ' hivis '],
  [/\babu[\s-]?abu\b/g, ' gray '],
  [/\btanpa\s+topi\b/g, ' nohat '],
  [/\btidak\s+(?:pakai|pake|memakai)\s+topi\b/g, ' nohat '],
  [/\bno\s+hats?\b/g, ' nohat '],
  [/\bwithout\s+(?:a\s+)?hats?\b/g, ' nohat '],
  [/\bnot\s+wearing\s+(?:a\s+)?hats?\b/g, ' nohat '],
  [/\bdark\s+upper\b/g, ' darkupper '],
  [/\blight\s+upper\b/g, ' lightupper '],
  [/\bbaju\s+gelap\b/g, ' darkupper '],
  [/\bbaju\s+terang\b/g, ' lightupper '],
];

function normalize(raw: string): string {
  let text = raw.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}\s-]/gu, ' ');
  for (const [pattern, replacement] of PHRASE_REPLACEMENTS) {
    text = text.replace(pattern, replacement);
  }
  return text.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function tokenize(text: string): string[] {
  return text ? text.split(' ').filter(Boolean) : [];
}

function nearby(
  tokens: string[],
  index: number,
  words: Set<string>,
  window = 2,
): boolean {
  const start = Math.max(0, index - window);
  const end = Math.min(tokens.length - 1, index + window);
  for (let i = start; i <= end; i += 1) {
    if (i !== index && words.has(tokens[i])) return true;
  }
  return false;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

const COLOR_ID: Record<string, string> = {
  black: 'hitam',
  white: 'putih',
  gray: 'abu-abu',
  red: 'merah',
  orange: 'oranye',
  yellow: 'kuning',
  green: 'hijau',
  blue: 'biru',
  brown: 'cokelat',
};

function colorLabel(colors: string[]): string {
  return colors.map((color) => COLOR_ID[color] ?? color).join('/');
}

function summarize(intent: Omit<ParsedIntent, 'summary'>): string {
  if (!intent.understood) {
    return intent.raw.trim()
      ? 'Frasa tidak dikenali sebagai atribut visual.'
      : 'Semua cuplikan terindeks.';
  }
  const parts: string[] = [];
  if (intent.hasHat === true) {
    parts.push(
      intent.hatColors.length
        ? `topi ${colorLabel(intent.hatColors)}`
        : 'memakai topi',
    );
  }
  if (intent.hasHat === false) parts.push('tanpa topi');
  if (intent.upperColors.length) {
    parts.push(`baju ${colorLabel(intent.upperColors)}`);
  }
  for (const mark of intent.markings) {
    if (mark === 'hat') continue;
    parts.push(mark.replace('_', ' '));
  }
  return parts.length ? parts.join(' · ') : 'Semua cuplikan terindeks.';
}

export function parseSearchIntent(raw?: string | null): ParsedIntent {
  const original = (raw ?? '').trim();
  if (!original) {
    const empty = {
      raw: '',
      understood: true,
      leftover: [],
      upperColors: [],
      hatColors: [],
      markings: [],
    };
    return { ...empty, summary: summarize(empty) };
  }

  const tokens = tokenize(normalize(original));
  const consumed = new Set<number>();
  const leftover: string[] = [];
  const upperColors: string[] = [];
  const hatColors: string[] = [];
  const markings: string[] = [];
  let hasHat: boolean | undefined;

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token === 'nohat') {
      hasHat = false;
      consumed.add(i);
      continue;
    }
    if (token === 'hivis') {
      markings.push('hi_vis');
      consumed.add(i);
      continue;
    }
    if (token === 'darkupper') {
      markings.push('dark_upper');
      consumed.add(i);
      continue;
    }
    if (token === 'lightupper') {
      markings.push('light_upper');
      consumed.add(i);
      continue;
    }
  }

  for (let i = 0; i < tokens.length; i += 1) {
    if (consumed.has(i)) continue;
    const token = tokens[i];
    const prev = tokens[i - 1];
    const negated = Boolean(prev && NEGATION.has(prev));

    if (HAT_WORDS.has(token)) {
      hasHat = negated ? false : hasHat === false ? false : true;
      consumed.add(i);
      if (negated) consumed.add(i - 1);
      continue;
    }
    if (BACKPACK_WORDS.has(token)) {
      if (!negated) markings.push('backpack');
      consumed.add(i);
      if (negated) consumed.add(i - 1);
      continue;
    }
    if (HIVIS_WORDS.has(token)) {
      if (!negated) markings.push('hi_vis');
      consumed.add(i);
      if (negated) consumed.add(i - 1);
      continue;
    }
    if (CLOTHING_WORDS.has(token) || FILLERS.has(token) || NEGATION.has(token)) {
      consumed.add(i);
      continue;
    }
    if (DARK_WORDS.has(token) && nearby(tokens, i, CLOTHING_WORDS)) {
      markings.push('dark_upper');
      consumed.add(i);
      continue;
    }
    if (LIGHT_WORDS.has(token) && nearby(tokens, i, CLOTHING_WORDS)) {
      markings.push('light_upper');
      consumed.add(i);
      continue;
    }

    const color = COLOR_ALIASES[token];
    if (color) {
      const hatNear = nearby(tokens, i, HAT_WORDS);
      const clothingNear = nearby(tokens, i, CLOTHING_WORDS);
      if (hatNear && !clothingNear) {
        hatColors.push(color);
        hasHat = hasHat === false ? false : true;
      } else {
        upperColors.push(color);
      }
      consumed.add(i);
      continue;
    }
  }

  for (let i = 0; i < tokens.length; i += 1) {
    if (!consumed.has(i) && !FILLERS.has(tokens[i]) && !NEGATION.has(tokens[i])) {
      leftover.push(tokens[i]);
    }
  }

  const understood = leftover.length === 0;
  const parsed = {
    raw: original,
    understood,
    leftover,
    hasHat,
    upperColors: unique(upperColors),
    hatColors: unique(hatColors),
    markings: unique(markings).filter((mark) =>
      MARKINGS.includes(mark as (typeof MARKINGS)[number]),
    ),
  };
  return { ...parsed, summary: summarize(parsed) };
}

export function intentHasAttributes(intent: ParsedIntent): boolean {
  return Boolean(
    intent.hasHat !== undefined ||
      intent.upperColors.length ||
      intent.hatColors.length ||
      intent.markings.length,
  );
}
