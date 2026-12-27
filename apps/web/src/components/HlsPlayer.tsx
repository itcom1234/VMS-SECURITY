'use client';

import { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { MTX_HLS_URL } from '@/lib/config';

type Props = {
  mtxPath: string;
  label: string;
  className?: string;
};

export function HlsPlayer({ mtxPath, label, className }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const src = `${MTX_HLS_URL.replace(/\/$/, '')}/${mtxPath}/index.m3u8`;
    const video = videoRef.current;
    if (!video) return;
    setError(null);
    setPlaying(false);

    let hls: Hls | null = null;

    if (Hls.isSupported()) {
      hls = new Hls({ lowLatencyMode: true });
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal) {
          setError('Playback unavailable');
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
    } else {
      setError('HLS not supported in this browser');
    }

    return () => {
      hls?.destroy();
      video.removeAttribute('src');
      video.load();
    };
  }, [mtxPath, attempt]);

  return (
    <div
      className={`relative bg-black rounded-lg overflow-hidden border border-slate-800 ${className ?? ''}`}
    >
      <video
        ref={videoRef}
        className="w-full h-full object-cover"
        autoPlay
        muted
        playsInline
        onPlaying={() => { setPlaying(true); setError(null); }}
        onWaiting={() => setPlaying(false)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => setError('Playback unavailable')}
      />
      <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/80 to-transparent px-3 py-2 flex justify-between items-end text-xs">
        <span className="font-medium truncate">{label}</span>
        {error ? (
          <button type="button" className="text-accent-warn text-right" onClick={() => setAttempt((n) => n + 1)}>
            {error} · Retry
          </button>
        ) : playing ? (
          <span className="text-accent font-mono">LIVE</span>
        ) : (
          <span className="text-slate-300">Waiting for video…</span>
        )}
      </div>
    </div>
  );
}