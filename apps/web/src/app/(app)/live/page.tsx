'use client';

import Link from 'next/link';
import { useState } from 'react';
import clsx from 'clsx';
import { camerasApi } from '@/lib/api';
import { usePoll } from '@/lib/use-poll';
import { StreamStatus } from '@/components/StreamStatus';
import { HlsPlayer } from '@/components/HlsPlayer';

type Layout = 1 | 4 | 9;

export default function LivePage() {
  const { data: cameras, failed } = usePoll(camerasApi.list);
  const [layout, setLayout] = useState<Layout>(4);
  const visible = cameras?.slice(0, layout) ?? [];
  const offline = cameras?.filter((c) => c.status === 'OFFLINE').length;
  const cols =
    layout === 1 ? 'grid-cols-1' : layout === 4 ? 'grid-cols-2' : 'grid-cols-3';

  return (
    <div className="p-6">
      <header className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-semibold">Live View</h2>
          <Link className="text-sm text-accent hover:underline" href="/incidents">
            {failed ? 'Status unavailable' : cameras ? `${offline} offline · ${cameras.length} cameras` : 'Stream Health'} · Review incidents →
          </Link>
        </div>
        <div className="flex gap-2">
          {([1, 4, 9] as Layout[]).map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setLayout(n)}
              className={clsx(
                'px-3 py-1.5 rounded-md text-sm border',
                layout === n
                  ? 'border-accent text-accent'
                  : 'border-slate-600 text-slate-400',
              )}
            >
              {n === 1 ? '1-up' : `${n}-tile`}
            </button>
          ))}
        </div>
      </header>

      {!cameras ? (
        <p className="text-slate-400">{failed ? 'Camera status unavailable. Retrying…' : 'Loading cameras…'}</p>
      ) : cameras.length === 0 ? (
        <div className="border border-dashed border-slate-700 rounded-xl p-12 text-center">
          <p className="text-slate-400 mb-4">No cameras configured yet.</p>
          <a href="/cameras" className="btn-primary inline-block">
            Add camera
          </a>
        </div>
      ) : (
        <div
          className={clsx('grid gap-3 auto-rows-fr', cols, 'max-sm:grid-cols-1')}
        >
          {visible.map((cam) => (
            <div key={cam.id} className="bg-surface-900 rounded-lg border border-slate-800">
              <HlsPlayer
                key={cam.status === 'STREAMING' ? 'ready' : 'waiting'}
                mtxPath={cam.mtxPath}
                label={cam.name}
                className="aspect-video"
              />
              <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                <StreamStatus camera={cam} stale={failed} />
                <Link href={`/incidents?cameraId=${cam.id}`} className="text-slate-300 hover:text-accent">Incidents →</Link>
              </div>
            </div>
          ))}
          {visible.length < layout &&
            Array.from({ length: layout - visible.length }).map((_, i) => (
              <div
                key={`empty-${i}`}
                className="border border-slate-800 rounded-lg bg-surface-800 flex items-center justify-center text-slate-600 text-sm"
              >
                Empty slot
              </div>
            ))}
        </div>
      )}
    </div>
  );
}