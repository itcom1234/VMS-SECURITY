import { mkdirSync } from 'fs';
import { isAbsolute, join, resolve } from 'path';

export function recordingsRoot(): string {
  const configured = process.env.RECORDINGS_DIR;
  const root = configured
    ? isAbsolute(configured)
      ? configured
      : resolve(process.cwd(), configured)
    : resolve(process.cwd(), '../../data/recordings');
  mkdirSync(root, { recursive: true });
  return root;
}

export function clipFile(cameraId: string, clipId: string): string {
  const dir = join(recordingsRoot(), cameraId);
  mkdirSync(dir, { recursive: true });
  return join(dir, `${clipId}.mp4`);
}

export function thumbFile(cameraId: string, hitId: string): string {
  const dir = join(recordingsRoot(), cameraId, 'thumbs');
  mkdirSync(dir, { recursive: true });
  return join(dir, `${hitId}.jpg`);
}
