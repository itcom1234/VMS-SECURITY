'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { mediaUrl, RecordingClip, searchApi } from '@/lib/api';
import { displayTime } from '@/components/StreamStatus';

export default function ClipPage() {
  return (
    <Suspense fallback={<p className="p-6">Loading clip…</p>}>
      <ClipPlayer />
    </Suspense>
  );
}

function ClipPlayer() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const offsetMs = Number(params.get('t') ?? 0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [clip, setClip] = useState<RecordingClip | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    searchApi
      .clip(id)
      .then(setClip)
      .catch(() => setError('Clip unavailable'));
  }, [id]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const seek = () => {
      const target = Math.max(0, offsetMs / 1000);
      if (Math.abs(video.currentTime - target) > 0.15) {
        video.currentTime = target;
      }
    };
    video.addEventListener('loadedmetadata', seek);
    video.addEventListener('loadeddata', seek);
    return () => {
      video.removeEventListener('loadedmetadata', seek);
      video.removeEventListener('loadeddata', seek);
    };
  }, [offsetMs, clip]);

  if (error) return <p className="p-6 text-accent-alert">{error}</p>;
  if (!clip) return <p className="p-6 text-slate-400">Loading…</p>;

  return (
    <div className="p-6 max-w-4xl space-y-4">
      <Link href="/search" className="text-sm text-slate-400 hover:text-white">
        ← Search results
      </Link>
      <h2 className="text-xl font-semibold">{clip.camera.name}</h2>
      <p className="text-sm text-slate-400">
        Recorded {displayTime(clip.startedAt)} · jump {(offsetMs / 1000).toFixed(1)}s
      </p>
      <video
        ref={videoRef}
        className="w-full rounded-xl bg-black aspect-video"
        src={mediaUrl(`/recordings/clips/${clip.id}/media`)}
        controls
        autoPlay
      />
      <p className="text-xs text-slate-500">
        Playback of the stored clip at the matched moment. Visual attributes only.
      </p>
    </div>
  );
}
