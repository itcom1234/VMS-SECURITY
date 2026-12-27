import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ClipStatus } from '@prisma/client';
import { ChildProcess, spawn } from 'child_process';
import { existsSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { PrismaService } from '../prisma/prisma.service';
import { clipFile, recordingsRoot } from './recordings-dir';

type Session = {
  cameraId: string;
  mtxPath: string;
  proc: ChildProcess;
  clipId: string;
  startedAt: Date;
  filePath: string;
};

@Injectable()
export class RecorderService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(RecorderService.name);
  private readonly sessions = new Map<string, Session>();
  private timer?: NodeJS.Timeout;
  private stopped = false;

  constructor(private prisma: PrismaService) {}

  onApplicationBootstrap() {
    void this.loop();
  }

  onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
    for (const session of this.sessions.values()) {
      session.proc.kill('SIGTERM');
    }
  }

  private async loop() {
    try {
      await this.reconcile();
    } catch (err) {
      this.logger.warn(`Recorder loop failed: ${String(err)}`);
    } finally {
      if (!this.stopped) this.timer = setTimeout(() => void this.loop(), 8000);
    }
  }

  async reconcile() {
    const cameras = await this.prisma.camera.findMany({
      where: { recordEnabled: true },
    });
    const wanted = new Set(cameras.map((c) => c.id));
    for (const [id, session] of this.sessions) {
      if (!wanted.has(id) || session.proc.exitCode !== null) {
        await this.stopSession(id);
      }
    }
    for (const camera of cameras) {
      if (!this.sessions.has(camera.id)) {
        await this.startSession(camera.id, camera.mtxPath);
      }
    }
    await this.harvestFinished();
  }

  private rtspUrl(mtxPath: string) {
    const base = process.env.MTX_RTSP_URL ?? 'rtsp://127.0.0.1:8554';
    return `${base.replace(/\/$/, '')}/${mtxPath}`;
  }

  private async startSession(cameraId: string, mtxPath: string) {
    const clip = await this.prisma.recordingClip.create({
      data: {
        cameraId,
        startedAt: new Date(),
        filePath: '',
        status: ClipStatus.RECORDING,
      },
    });
    const filePath = clipFile(cameraId, clip.id);
    await this.prisma.recordingClip.update({
      where: { id: clip.id },
      data: { filePath },
    });
    const proc = spawn(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-rtsp_transport',
        'tcp',
        '-i',
        this.rtspUrl(mtxPath),
        '-an',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-pix_fmt',
        'yuv420p',
        '-t',
        process.env.RECORD_SEGMENT_SEC ?? '20',
        filePath,
      ],
      { stdio: 'ignore' },
    );
    this.sessions.set(cameraId, {
      cameraId,
      mtxPath,
      proc,
      clipId: clip.id,
      startedAt: clip.startedAt,
      filePath,
    });
    proc.on('exit', () => {
      void this.finishSession(cameraId);
    });
  }

  private async stopSession(cameraId: string) {
    const session = this.sessions.get(cameraId);
    if (!session) return;
    if (session.proc.exitCode === null) session.proc.kill('SIGTERM');
    await this.finishSession(cameraId);
  }

  private async finishSession(cameraId: string) {
    const session = this.sessions.get(cameraId);
    if (!session) return;
    this.sessions.delete(cameraId);
    const endedAt = new Date();
    const durationMs = endedAt.getTime() - session.startedAt.getTime();
    const ok =
      existsSync(session.filePath) && statSync(session.filePath).size > 1024;
    await this.prisma.recordingClip.update({
      where: { id: session.clipId },
      data: ok
        ? {
            endedAt,
            durationMs,
            status: ClipStatus.READY,
          }
        : {
            endedAt,
            durationMs,
            status: ClipStatus.FAILED,
            failReason: 'Recorder produced no usable clip',
          },
    });
  }

  private async harvestFinished() {
    const root = recordingsRoot();
    if (!existsSync(root)) return;
    for (const cameraId of readdirSync(root)) {
      const dir = join(root, cameraId);
      try {
        statSync(dir);
      } catch {
        continue;
      }
    }
  }
}
