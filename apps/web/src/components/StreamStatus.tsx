import Link from 'next/link';
import { Camera } from '@/lib/api';

export const displayTime = (value: string | Date | null) => value
  ? new Date(value).toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Makassar',
  }) + ' WITA'
  : 'Not observed';

const labels = {
  STREAMING: ['Streaming', 'text-accent'],
  OFFLINE: ['Offline', 'text-rose-400'],
  CHECKING: ['Checking', 'text-amber-300'],
  UNKNOWN: ['Unverified', 'text-slate-400'],
  ERROR: ['Setup error', 'text-amber-300'],
};

export function StreamStatus({ camera, stale }: { camera: Camera; stale?: boolean }) {
  const [label, color] = labels[stale ? 'UNKNOWN' : camera.status];
  return (
    <Link href={`/incidents?cameraId=${camera.id}`}
      title={`Incident history · Last check: ${displayTime(camera.checkedAt)}`}
      className={`inline-flex items-center gap-2 whitespace-nowrap text-xs font-medium hover:underline ${color}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {label}
    </Link>
  );
}
