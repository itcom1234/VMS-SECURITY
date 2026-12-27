'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useState } from 'react';
import { Activity, ArrowUpRight, CheckCheck, CircleCheck, CircleHelp, CircleOff, RefreshCw, TriangleAlert } from 'lucide-react';
import { camerasApi, Incident, incidentsApi } from '@/lib/api';
import { usePoll } from '@/lib/use-poll';
import { displayTime } from '@/components/StreamStatus';

function elapsed(item: Incident) {
  const seconds = Math.max(0, Math.floor(((item.endedAt ? Date.parse(item.endedAt) : Date.now()) - Date.parse(item.startedAt)) / 1000));
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
}

export default function StreamHealthPage() {
  return <Suspense fallback={<p className="p-6">Loading stream health…</p>}><Console /></Suspense>;
}

function Console() {
  const router = useRouter();
  const params = useSearchParams();
  const query = params.toString();
  const cameraId = params.get('cameraId') ?? '';
  const state = params.get('state') ?? '';
  const ack = params.get('ack') ?? '';
  const page = Number(params.get('page') ?? 1);
  const { data: cameras, failed: cameraError } = usePoll(camerasApi.list);
  const load = useCallback(() => incidentsApi.list(query), [query]);
  const { data, updated, failed, reload } = usePoll(load);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');

  function filter(changes: Record<string, string>) {
    const next = new URLSearchParams(query);
    next.delete('page');
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setNotice('');
    router.replace(`/incidents?${next}`, { scroll: false });
  }

  async function acknowledge(item: Incident) {
    setBusy(item.id);
    setNotice('');
    try {
      const result = await incidentsApi.ack(item.id);
      setNotice(`${item.cameraName} acknowledged by ${result.operator?.name ?? 'operator'}.`);
      await reload();
    } catch {
      setNotice('Could not acknowledge this incident. Refresh and try again.');
    } finally {
      setBusy('');
    }
  }

  const streaming = cameras?.filter((c) => c.status === 'STREAMING').length;
  const uncertain = cameras?.filter((c) => ['CHECKING', 'UNKNOWN', 'ERROR'].includes(c.status));
  const selected = cameras?.find((c) => c.id === cameraId);
  const metrics = [
    { title: 'Streaming', icon: Activity, value: !cameras || cameraError ? '—' : `${streaming} / ${cameras.length}`, color: 'text-accent' },
    { title: 'Unverified', icon: CircleHelp, value: cameraError ? '—' : uncertain?.length, color: 'text-slate-300' },
    { title: 'Open incidents', icon: CircleOff, value: data?.active, color: 'text-rose-400' },
    { title: 'Awaiting response', icon: TriangleAlert, value: data?.pending, color: 'text-amber-300' },
  ];

  return (
    <div className="p-4 lg:p-8 max-w-[1500px] mx-auto space-y-6">
      <header className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h2 className="text-2xl font-semibold">Stream Health</h2>
          <p className="mt-1 text-sm text-slate-400">MediaMTX ingest · All registered cameras</p>
        </div>
        <button className="btn-ghost flex gap-2 items-center text-xs text-slate-300" onClick={() => void reload()}>
          <RefreshCw size={14} /> Refresh log
        </button>
      </header>
      {(failed || cameraError) && (
        <p role="alert" className="text-amber-300 text-sm">
          Updates unavailable. Last results may be stale. Retrying automatically. <Link className="underline" href="/incidents">Reset filters</Link>
        </p>
      )}
      <div className="grid grid-cols-2 xl:grid-cols-4 rounded-xl overflow-hidden border border-slate-800 gap-px bg-slate-800">
        {metrics.map(({ title, icon: Icon, value, color }) => (
          <div key={title} className="bg-surface-900 p-4 lg:p-5">
            <div className="flex items-center gap-2 text-slate-300 text-sm"><Icon size={16} className={color} /> {title}</div>
            <div className={`mt-2 text-2xl font-semibold tabular-nums ${color}`}>{value ?? '—'}</div>
          </div>
        ))}
      </div>
      {uncertain && uncertain.length > 0 && !cameraError && (
        <p className="text-sm text-amber-200">
          {uncertain.some((c) => c.status === 'ERROR')
            ? 'Stream setup failed. Ask an admin to check the source and MediaMTX configuration.'
            : 'Some streams are starting or lack recent measurements. If this persists, check the MediaMTX control API.'}
          {' '}<Link href="/cameras" className="underline">Review cameras</Link>
        </p>
      )}
      <section className="border border-slate-800 rounded-xl bg-surface-900">
        <div className="p-4 lg:p-5 space-y-4">
          <div className="flex flex-wrap gap-2 justify-between items-baseline">
            <h3 className="text-lg font-semibold">Incident log <span className="text-slate-400 text-sm ml-1">{data?.total}</span></h3>
            <span className="text-xs text-slate-400">Last refresh · {updated ? displayTime(updated) : '—'}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Camera" className="sm:w-56" value={cameraId} onChange={(e) => filter({ cameraId: e.target.value })}>
              <option value="">All cameras</option>
              {cameraId && !selected && <option value={cameraId}>Unavailable camera</option>}
              {cameras?.map((c) => <option key={c.id} value={c.id}>{c.name}{c.site && ` · ${c.site}`}</option>)}
            </select>
            <select aria-label="Incident state" className="sm:w-44" value={state} onChange={(e) => filter({ state: e.target.value })}>
              <option value="">All states</option>
              <option value="open">Open</option>
              <option value="recovered">Recovered</option>
              <option value="removed">Camera removed</option>
            </select>
            <select aria-label="Response" className="sm:w-48" value={ack} onChange={(e) => filter({ ack: e.target.value })}>
              <option value="">All responses</option>
              <option value="pending">Unacknowledged</option>
              <option value="acknowledged">Acknowledged</option>
            </select>
            {query && <Link className="text-sm text-accent px-2 hover:underline" href="/incidents">Clear filters</Link>}
          </div>
          {selected && <p className="text-sm text-slate-400">
            Last stream data: {displayTime(selected.lastStreamAt)} · <Link className="text-accent" href={`/cameras/${selected.id}`}>Open camera ↗</Link>
          </p>}
        </div>
        {!data && !failed && <p className="p-6 text-sm text-slate-400">Loading incidents…</p>}
        {data?.items.length === 0 && (
          <p className="text-center border-t border-slate-800 text-slate-400 p-10">
            {query ? 'No incidents match these filters.' : 'No stream outages recorded.'}
          </p>
        )}
        {data && data.items.length > 0 && (
          <div className="hidden xl:grid grid-cols-[1fr_1.15fr_1.15fr_1fr] gap-4 py-3 px-5 bg-surface-800 text-xs text-slate-400 font-medium">
            <span>Camera / Site</span><span>Outage started</span><span>State / Duration</span><span>Response</span>
          </div>
        )}
        <ul>
          {data?.items.map((item) => (
            <li key={item.id} className="grid sm:grid-cols-2 xl:grid-cols-[1fr_1.15fr_1.15fr_1fr] items-center gap-4 border-t border-slate-800 px-5 py-5 text-sm">
              <div className="min-w-0 break-words">
                {item.cameraId ? (
                  <Link className="font-medium hover:text-accent" href={`/cameras/${item.cameraId}`}>
                    {item.cameraName} <ArrowUpRight className="inline text-slate-500" size={14} />
                  </Link>
                ) : item.cameraName}
                <p className="mt-1 text-xs text-slate-400">{item.site || 'No site assigned'}</p>
              </div>
              <div>
                <span>{item.stalled ? 'Data stalled' : 'Stream unavailable'}</span>
                <p className="mt-1 text-xs text-slate-400">{displayTime(item.startedAt)}</p>
              </div>
              <div>
                <div className="flex gap-2 items-center">
                  {item.removed ? 'Camera removed' : item.endedAt
                    ? <span className="inline-flex items-center gap-1.5 text-accent"><CircleCheck size={15} />Recovered</span>
                    : <span className="inline-flex items-center gap-1.5 text-rose-400"><CircleOff size={15} />Open</span>}
                  <span className="text-xs font-mono text-slate-300">{elapsed(item)}</span>
                </div>
                <p className="mt-1 text-xs text-slate-400">{item.endedAt ? displayTime(item.endedAt) : 'Awaiting stream data'}</p>
              </div>
              {item.acknowledgedAt ? (
                <div>
                  <span className="inline-flex gap-1 items-center"><CheckCheck size={16} className="text-accent" />{item.operator?.name ?? 'Acknowledged'}</span>
                  <p className="text-xs text-slate-400 mt-1">{displayTime(item.acknowledgedAt)}</p>
                </div>
              ) : (
                <button disabled={Boolean(busy)} onClick={() => void acknowledge(item)}
                  className={`${item.endedAt ? 'btn-ghost' : 'btn-primary'} justify-self-start disabled:opacity-50`}>
                  {busy === item.id ? 'Saving…' : 'Acknowledge'}
                </button>
              )}
            </li>
          ))}
        </ul>
        <footer className="flex flex-wrap justify-between items-center gap-3 p-4 lg:px-5 border-t border-slate-800 text-xs text-slate-400">
          <span role="status">{notice || 'Acknowledging records your response. Recovery requires new stream data.'}</span>
          {data && (data.pages > 1 || page > 1) && (
            <div className="flex items-center gap-3">
              <button disabled={page <= 1} className="text-accent disabled:text-slate-500" onClick={() => filter({ page: String(page - 1) })}>Previous</button>
              {page} / {data.pages}
              <button disabled={page >= data.pages} className="text-accent disabled:text-slate-500" onClick={() => filter({ page: String(page + 1) })}>Next</button>
            </div>
          )}
        </footer>
      </section>
    </div>
  );
}
