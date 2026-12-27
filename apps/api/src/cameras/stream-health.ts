import { Camera, CameraStatus } from '@prisma/client';
import type { PathSample } from '../mediamtx/mediamtx.service';

export const POLL_MS = 5_000;
const STALE_MS = 3 * POLL_MS;
type Measurement = Pick<Camera, 'checkedAt' | 'status' | 'receivedBytes' | 'failureSince'>;

export function currentStatus(camera: Measurement, now = Date.now()): CameraStatus {
  return !camera.checkedAt || now - camera.checkedAt.getTime() > STALE_MS
    ? CameraStatus.UNKNOWN
    : camera.status;
}

export function measure(camera: Measurement, sample: PathSample, now: Date) {
  const receivedBytes = BigInt(sample.bytesReceived);
  const previous = camera.receivedBytes;
  const fresh = currentStatus(camera, now.getTime()) !== 'UNKNOWN';
  const data = { checkedAt: now, receivedBytes };
  // A ready path by itself does not prove packets are still arriving.
  if (sample.ready && fresh && previous !== null && receivedBytes > previous) {
    return { ...data, status: CameraStatus.STREAMING, lastStreamAt: now, failureSince: null };
  }
  if (sample.ready && (!fresh || previous === null || receivedBytes < previous)) {
    return { ...data, status: CameraStatus.CHECKING, failureSince: null };
  }
  const failureSince = (fresh && camera.failureSince) || now;
  const confirmed = now.getTime() - failureSince.getTime() >= 2 * POLL_MS;
  return {
    ...data,
    status: confirmed ? CameraStatus.OFFLINE : CameraStatus.CHECKING,
    failureSince,
  };
}
