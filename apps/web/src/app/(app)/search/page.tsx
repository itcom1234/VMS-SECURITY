'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useEffect, useMemo, useState } from 'react';
import { camerasApi, mediaUrl, searchApi, SearchHit, SearchResult } from '@/lib/api';
import { displayTime } from '@/components/StreamStatus';
import { usePoll } from '@/lib/use-poll';

const COLOR_SWATCH: Record<string, string> = {
  black: '#111827',
  white: '#f8fafc',
  gray: '#94a3b8',
  red: '#ef4444',
  orange: '#f97316',
  yellow: '#eab308',
  green: '#22c55e',
  blue: '#3b82f6',
  brown: '#92400e',
};

const EXAMPLES = ['topi', 'pake topi putih', 'baju merah', 'white hat'];

export default function SearchPage() {
  return (
    <Suspense fallback={<p className="p-6">Loading search…</p>}>
      <SearchConsole />
    </Suspense>
  );
}

function SearchConsole() {
  const router = useRouter();
  const params = useSearchParams();
  const query = params.toString();
  const phrase = params.get('q') ?? '';
  const { data: cameras } = usePoll(camerasApi.list);
  const [vocab, setVocab] = useState<{
    upperColors: string[];
    markings: string[];
    maxCameras: number;
    note: string;
  } | null>(null);
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [parsedSummary, setParsedSummary] = useState<string | null>(null);
  const [understood, setUnderstood] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(phrase);

  const selectedColors = useMemo(
    () => (params.get('upperColors') ?? '').split(',').filter(Boolean),
    [params],
  );
  const selectedMarks = useMemo(
    () => (params.get('markings') ?? '').split(',').filter(Boolean),
    [params],
  );
  const selectedCams = useMemo(
    () => (params.get('cameraIds') ?? '').split(',').filter(Boolean),
    [params],
  );

  useEffect(() => {
    setDraft(phrase);
  }, [phrase]);

  useEffect(() => {
    searchApi.vocabulary().then(setVocab).catch(() => setVocab(null));
  }, []);

  useEffect(() => {
    if (!query) {
      setHits(null);
      setParsedSummary(null);
      return;
    }
    setBusy(true);
    setError(null);
    searchApi
      .recordings(query)
      .then((result: SearchResult) => {
        setHits(result.items);
        setParsedSummary(result.parsed?.summary ?? null);
        setUnderstood(result.parsed?.understood ?? true);
      })
      .catch((err) => {
        setHits([]);
        setError(err instanceof Error ? err.message : 'Search failed');
      })
      .finally(() => setBusy(false));
  }, [query]);

  function applySearch(nextPhrase: string, form?: HTMLFormElement) {
    const next = new URLSearchParams();
    const trimmed = nextPhrase.trim();
    if (trimmed) next.set('q', trimmed);
    if (form) {
      const fd = new FormData(form);
      const colors = fd.getAll('upperColors').map(String);
      const marks = fd.getAll('markings').map(String);
      const cams = fd.getAll('cameraIds').map(String);
      if (colors.length) next.set('upperColors', colors.join(','));
      if (marks.length) next.set('markings', marks.join(','));
      if (cams.length) next.set('cameraIds', cams.join(','));
      const hasHat = String(fd.get('hasHat') ?? '');
      if (hasHat) next.set('hasHat', hasHat);
      const from = String(fd.get('from') ?? '');
      const to = String(fd.get('to') ?? '');
      if (from) next.set('from', new Date(from).toISOString());
      if (to) next.set('to', new Date(to).toISOString());
    } else {
      for (const key of ['upperColors', 'markings', 'cameraIds', 'hasHat', 'from', 'to']) {
        const value = params.get(key);
        if (value) next.set(key, value);
      }
    }
    router.replace(`/search?${next.toString()}`);
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    applySearch(draft, e.currentTarget);
  }

  return (
    <div className="p-6 max-w-6xl space-y-6">
      <header>
        <h2 className="text-xl font-semibold">Smart Search</h2>
        <p className="text-sm text-slate-400 mt-1">
          Ketik satu frasa, misalnya “topi” atau “pake topi putih”. Hasil adalah
          atribut visual lintas kamera, bukan identitas.
        </p>
      </header>

      <form
        key={query || 'blank'}
        onSubmit={onSubmit}
        className="border border-slate-800 rounded-xl bg-surface-900 p-4 space-y-4"
      >
        <label className="block text-sm">
          Cari rekaman
          <div className="mt-2 flex flex-col sm:flex-row gap-2">
            <input
              name="q"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="topi, pake topi putih, baju merah…"
              autoComplete="off"
              className="flex-1 text-base py-3"
            />
            <button type="submit" className="btn-primary sm:px-6">
              Cari
            </button>
          </div>
        </label>
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              className="btn-ghost text-xs"
              onClick={() => {
                setDraft(example);
                applySearch(example);
              }}
            >
              {example}
            </button>
          ))}
        </div>

        <details className="border border-slate-800 rounded-lg p-3">
          <summary className="cursor-pointer text-sm text-slate-400">
            Filter lanjutan (opsional)
          </summary>
          <div className="mt-4 space-y-4">
            <fieldset>
              <legend className="text-xs uppercase tracking-wide text-slate-500 mb-2">
                Upper clothing color
              </legend>
              <div className="flex flex-wrap gap-2">
                {(vocab?.upperColors ?? Object.keys(COLOR_SWATCH)).map((color) => (
                  <label
                    key={color}
                    className="flex items-center gap-2 text-sm border border-slate-700 rounded-md px-2 py-1"
                  >
                    <input
                      type="checkbox"
                      name="upperColors"
                      value={color}
                      defaultChecked={selectedColors.includes(color)}
                    />
                    <span
                      className="w-3 h-3 rounded-full border border-slate-600"
                      style={{ background: COLOR_SWATCH[color] ?? '#64748b' }}
                    />
                    {color}
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="grid md:grid-cols-3 gap-3">
              <label className="text-sm">
                Hat
                <select name="hasHat" defaultValue={params.get('hasHat') ?? ''} className="mt-1">
                  <option value="">Any</option>
                  <option value="true">Wearing a hat</option>
                  <option value="false">No hat</option>
                </select>
              </label>
              <label className="text-sm">
                From
                <input type="datetime-local" name="from" className="mt-1" />
              </label>
              <label className="text-sm">
                To
                <input type="datetime-local" name="to" className="mt-1" />
              </label>
            </div>

            <fieldset>
              <legend className="text-xs uppercase tracking-wide text-slate-500 mb-2">
                Other markings
              </legend>
              <div className="flex flex-wrap gap-2">
                {(vocab?.markings ?? []).filter((m) => m !== 'hat').map((mark) => (
                  <label key={mark} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="markings"
                      value={mark}
                      defaultChecked={selectedMarks.includes(mark)}
                    />
                    {mark.replace('_', ' ')}
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-xs uppercase tracking-wide text-slate-500 mb-2">
                Cameras (max {vocab?.maxCameras ?? 16})
              </legend>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {(cameras ?? []).map((camera) => (
                  <label key={camera.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="cameraIds"
                      value={camera.id}
                      defaultChecked={selectedCams.includes(camera.id)}
                    />
                    {camera.name}
                    {camera.recordEnabled ? (
                      <span className="text-[10px] text-accent">REC</span>
                    ) : null}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </details>
      </form>

      {error && <p role="alert" className="text-accent-alert text-sm">{error}</p>}
      {busy && <p className="text-slate-400 text-sm">Mencari…</p>}
      {parsedSummary && !busy && (
        <p className="text-sm text-slate-400">
          Dipahami sebagai: <span className="text-slate-200">{parsedSummary}</span>
        </p>
      )}

      {hits && hits.length === 0 && !busy && (
        <p className="text-slate-500 border border-dashed border-slate-700 rounded-lg p-8 text-center">
          {understood
            ? 'Tidak ada rekaman yang cocok dengan frasa ini.'
            : 'Frasa itu tidak dikenali. Coba “topi”, “pake topi putih”, atau “baju merah”.'}
        </p>
      )}

      {hits && hits.length > 0 && (
        <ol className="space-y-3">
          {hits.map((hit, index) => (
            <li
              key={hit.id}
              className="flex gap-4 p-3 rounded-xl border border-slate-800 bg-surface-900"
            >
              <div className="text-xs font-mono text-slate-500 w-8 pt-1">
                {String(index + 1).padStart(2, '0')}
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={mediaUrl(hit.thumbnailUrl)}
                alt={`${hit.upperColor} clothing on ${hit.cameraName}`}
                className="w-24 h-24 object-cover rounded-md bg-surface-800"
              />
              <div className="min-w-0 flex-1">
                <div className="font-medium">{hit.cameraName}</div>
                <div className="text-xs text-slate-400 font-mono">
                  {displayTime(hit.observedAt)} · +{(hit.offsetMs / 1000).toFixed(1)}s
                </div>
                <div className="text-sm text-slate-300 mt-1">
                  {hit.upperColor} upper
                  {hit.hasHat ? ` · ${hit.hatColor ? `${hit.hatColor} hat` : 'hat'}` : ''}
                  {hit.markings.filter((mark) => mark !== 'hat').length
                    ? ` · ${hit.markings.filter((mark) => mark !== 'hat').join(', ')}`
                    : ''}
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Visual attributes only — not an identity match.
                </p>
                <Link
                  href={`/search/clips/${hit.clipId}?t=${hit.offsetMs}`}
                  className="inline-block mt-2 text-sm text-accent hover:underline"
                >
                  Jump to clip →
                </Link>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
