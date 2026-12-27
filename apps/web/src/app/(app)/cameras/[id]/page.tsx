'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { authApi, camerasApi, User } from '@/lib/api';
import { HlsPlayer } from '@/components/HlsPlayer';
import { StreamStatus, displayTime } from '@/components/StreamStatus';
import { usePoll } from '@/lib/use-poll';

export default function CameraDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const get = useCallback(() => camerasApi.get(id), [id]);
  const { data: camera, failed, reload } = usePoll(get);
  const [user, setUser] = useState<User | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    authApi.me().then(setUser);
  }, [id]);

  async function onSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (user?.role !== 'ADMIN') return;
    const form = e.currentTarget;
    const fd = new FormData(form);
    try {
      await camerasApi.update(id, {
        name: fd.get('name'),
        rtspUrl: fd.get('rtspUrl') || undefined,
        username: fd.get('username') || undefined,
        password: fd.get('password') || undefined,
        aiEnabled: fd.get('aiEnabled') === 'on',
        recordEnabled: fd.get('recordEnabled') === 'on',
        scoreThreshold: Number(fd.get('scoreThreshold')),
      });
      for (const field of ['rtspUrl', 'username', 'password']) {
        (form.elements.namedItem(field) as HTMLInputElement).value = '';
      }
      setMessage('Saved');
      await reload();
    } catch {
      setMessage('Could not save camera. Check the source and settings.');
    }
  }

  if (!camera) return <p className="p-6 text-slate-400">{failed ? 'Camera unavailable' : 'Loading…'}</p>;

  return (
    <div className="p-6 max-w-4xl space-y-6">
      <button type="button" onClick={() => router.back()} className="text-sm text-slate-400 hover:text-white">
        ← Back
      </button>
      <div className="space-y-2">
        <h2 className="text-xl font-semibold">{camera.name}</h2>
        <div className="flex flex-wrap gap-4 text-sm items-center">
          <StreamStatus camera={camera} stale={failed} />
          <Link className="text-accent hover:underline" href={`/incidents?cameraId=${id}`}>Incident history →</Link>
        </div>
        <p className="text-xs text-slate-400">Last stream data: {displayTime(camera.lastStreamAt)} · Last check: {displayTime(camera.checkedAt)}</p>
      </div>
      <HlsPlayer key={camera.status === 'STREAMING' ? 'ready' : 'waiting'} mtxPath={camera.mtxPath} label="Preview" className="aspect-video max-h-[360px]" />
      {user?.role === 'ADMIN' && <form onSubmit={onSave} className="space-y-3 border border-slate-800 rounded-xl p-4 bg-surface-900">
        <input name="name" defaultValue={camera.name} required />
        <p className="text-sm text-slate-400">Leave source fields blank to keep current settings. A new address requires re-entering credentials.</p>
        <input name="rtspUrl" placeholder="Replacement RTSP URL" autoComplete="off" />
        <input name="username" placeholder="RTSP username" autoComplete="off" />
        <input name="password" type="password" placeholder="RTSP password" autoComplete="new-password" />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="aiEnabled"
            defaultChecked={camera.aiEnabled}
          />
          AI enabled
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="recordEnabled"
            defaultChecked={camera.recordEnabled}
          />
          Record this camera (opt-in, needed for smart search)
        </label>
        <input
          name="scoreThreshold"
          type="number"
          step="0.05"
          min="0"
          max="1"
          defaultValue={camera.scoreThreshold}
        />
        <button type="submit" className="btn-primary">Update</button>
        {message && <p className="text-accent text-sm">{message}</p>}
      </form>}
      <p className="text-xs text-slate-500 font-mono break-all">
        HLS: {camera.hlsUrl} · WebRTC base: {camera.webrtcUrl}
      </p>
    </div>
  );
}