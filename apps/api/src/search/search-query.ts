export const MAX_SEARCH_CAMERAS = 16;
export const DEDUPE_WINDOW_MS = 8000;

export const UPPER_COLORS = [
  'black',
  'white',
  'gray',
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'brown',
] as const;

export const MARKINGS = [
  'hat',
  'backpack',
  'hi_vis',
  'dark_upper',
  'light_upper',
] as const;

export type SearchHit = {
  id: string;
  cameraId: string;
  observedAt: Date | string;
  offsetMs: number;
  upperColor: string;
  hasHat: boolean;
  hatColor?: string | null;
  markings: string[];
};

export type SearchFilters = {
  cameraIds: string[];
  upperColors: string[];
  hatColors: string[];
  hasHat?: boolean;
  markings: string[];
  from?: Date;
  to?: Date;
};

export class SearchQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SearchQueryError';
  }
}

export function parseCsv(value?: string | string[]): string[] {
  if (!value) return [];
  const parts = Array.isArray(value) ? value : value.split(',');
  return [...new Set(parts.map((p) => p.trim().toLowerCase()).filter(Boolean))];
}

export function parseBool(value?: string | boolean): boolean | undefined {
  if (value === undefined || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  throw new SearchQueryError('hasHat must be true or false');
}

export function normalizeFilters(input: {
  cameraIds?: string | string[];
  upperColors?: string | string[];
  hatColors?: string | string[];
  hasHat?: string | boolean;
  markings?: string | string[];
  from?: string;
  to?: string;
}): SearchFilters {
  const cameraIds = parseCsv(input.cameraIds);
  if (cameraIds.length > MAX_SEARCH_CAMERAS) {
    throw new SearchQueryError(
      `Select at most ${MAX_SEARCH_CAMERAS} cameras for one search`,
    );
  }
  const upperColors = parseCsv(input.upperColors);
  for (const color of upperColors) {
    if (!UPPER_COLORS.includes(color as (typeof UPPER_COLORS)[number])) {
      throw new SearchQueryError(`Unknown clothing color: ${color}`);
    }
  }
  const hatColors = parseCsv(input.hatColors);
  for (const color of hatColors) {
    if (!UPPER_COLORS.includes(color as (typeof UPPER_COLORS)[number])) {
      throw new SearchQueryError(`Unknown hat color: ${color}`);
    }
  }
  const markings = parseCsv(input.markings);
  for (const mark of markings) {
    if (!MARKINGS.includes(mark as (typeof MARKINGS)[number])) {
      throw new SearchQueryError(`Unknown marking: ${mark}`);
    }
  }
  const from = input.from ? new Date(input.from) : undefined;
  const to = input.to ? new Date(input.to) : undefined;
  if (from && Number.isNaN(from.getTime())) {
    throw new SearchQueryError('Invalid from timestamp');
  }
  if (to && Number.isNaN(to.getTime())) {
    throw new SearchQueryError('Invalid to timestamp');
  }
  return {
    cameraIds,
    upperColors,
    hatColors,
    hasHat: parseBool(input.hasHat) ?? (hatColors.length ? true : undefined),
    markings,
    from,
    to,
  };
}

export function hitTime(hit: SearchHit): number {
  return new Date(hit.observedAt).getTime();
}

export function matchesHit(hit: SearchHit, filters: SearchFilters): boolean {
  if (filters.cameraIds.length && !filters.cameraIds.includes(hit.cameraId)) {
    return false;
  }
  if (
    filters.upperColors.length &&
    !filters.upperColors.includes(hit.upperColor)
  ) {
    return false;
  }
  if (filters.hasHat === true && !hit.hasHat) return false;
  if (filters.hasHat === false && hit.hasHat) return false;
  if (filters.hatColors.length) {
    if (!hit.hasHat) return false;
    if (!hit.hatColor || !filters.hatColors.includes(hit.hatColor)) return false;
  }
  if (filters.markings.includes('hat') && !hit.hasHat) return false;
  const required = filters.markings.filter((m) => m !== 'hat');
  if (required.length && !required.every((m) => hit.markings.includes(m))) {
    return false;
  }
  const ts = hitTime(hit);
  if (filters.from && ts < filters.from.getTime()) return false;
  if (filters.to && ts > filters.to.getTime()) return false;
  return true;
}

export function chronological<T extends SearchHit>(hits: T[]): T[] {
  return [...hits].sort((a, b) => {
    const dt = hitTime(a) - hitTime(b);
    if (dt !== 0) return dt;
    return a.cameraId.localeCompare(b.cameraId) || a.id.localeCompare(b.id);
  });
}

export function dedupeHits<T extends SearchHit>(
  hits: T[],
  windowMs = DEDUPE_WINDOW_MS,
): T[] {
  const ordered = chronological(hits);
  const kept: T[] = [];
  for (const hit of ordered) {
    const duplicate = kept.find((prev) => {
      if (prev.cameraId !== hit.cameraId) return false;
      if (prev.upperColor !== hit.upperColor) return false;
      if (prev.hasHat !== hit.hasHat) return false;
      return Math.abs(hitTime(hit) - hitTime(prev)) <= windowMs;
    });
    if (!duplicate) kept.push(hit);
  }
  return kept;
}

export function applySearch<T extends SearchHit>(
  hits: T[],
  filters: SearchFilters,
): T[] {
  return dedupeHits(chronological(hits.filter((hit) => matchesHit(hit, filters))));
}
