import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Camera, CameraStatus } from '@prisma/client';
import { buildRtspSource } from '../common/crypto.util';
import { MediaMtxService, PathSample } from '../mediamtx/mediamtx.service';
import { PrismaService } from '../prisma/prisma.service';
import { measure, POLL_MS } from './stream-health';

@Injectable()
export class StreamMonitor implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(StreamMonitor.name);
  private readonly provisioned = new Map<string, number>();
  private timer?: NodeJS.Timeout;
  private stopped = false;
  private unavailable = false;

  constructor(private prisma: PrismaService, private mtx: MediaMtxService) {}

  onApplicationBootstrap() {
    void this.run();
  }

  onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private async run() {
    try {
      await this.poll();
      this.unavailable = false;
    } catch {
      // Never turn control-plane failures into a fleet-wide outage.
      if (!this.unavailable) this.logger.warn('Stream monitoring unavailable; retrying');
      this.unavailable = true;
    } finally {
      if (!this.stopped) this.timer = setTimeout(() => void this.run(), POLL_MS);
    }
  }

  async poll() {
    const cameras = await this.prisma.camera.findMany();
    const ids = new Set(cameras.map((c) => c.id));
    for (const id of this.provisioned.keys()) {
      if (!ids.has(id)) this.provisioned.delete(id);
    }
    if (!cameras.length) return;

    const paths = await this.mtx.samples();
    const now = new Date();
    // Bound concurrent DB and path writes even on a cold MediaMTX restart.
    for (let i = 0; i < cameras.length; i += 8) {
      await Promise.all(cameras.slice(i, i + 8).map(async (camera) => {
        try {
          await this.observe(camera, paths.get(camera.mtxPath), now);
        } catch {
          this.logger.warn(`Unable to record stream health for ${camera.mtxPath}`);
        }
      }));
    }
  }

  private async observe(camera: Camera, sample: PathSample | undefined, now: Date) {
    const { id, sourceRevision, checkedAt, mtxPath } = camera;
    const where = { id, sourceRevision, checkedAt };
    if (!sample || this.provisioned.get(id) !== sourceRevision) {
      // Reconcile MVP on-demand paths, edits and paths lost on MediaMTX restart.
      // Do not evaluate a sample taken before the current source was provisioned.
      this.provisioned.delete(id);
      let status: CameraStatus = CameraStatus.CHECKING;
      try {
        const url = buildRtspSource(camera.rtspUrl, camera.username, camera.passwordEnc);
        await this.mtx.provisionPath(mtxPath, url);
        this.provisioned.set(id, sourceRevision);
      } catch {
        status = CameraStatus.ERROR;
      }
      const result = await this.prisma.camera.updateMany({
        where, data: { status, checkedAt: now, receivedBytes: null, failureSince: null },
      });
      if (!result.count && !(await this.prisma.camera.findUnique({ where: { id }, select: { id: true } }))) {
        await this.mtx.removePath(mtxPath);
      }
      return;
    }

    const data = measure(camera, sample, now);
    await this.prisma.$transaction(async (tx) => {
      // Compare-and-set discards concurrent observations and pre-edit samples.
      const result = await tx.camera.updateMany({ where, data });
      if (!result.count || data.status === camera.status) return;
      if (data.status === 'OFFLINE') {
        await tx.streamIncident.createMany({
          data: [{
            cameraId: id, cameraName: camera.name, site: camera.site,
            startedAt: data.failureSince, stalled: sample.ready,
          }],
          skipDuplicates: true,
        });
      } else if (data.status === 'STREAMING') {
        await tx.streamIncident.updateMany({
          where: { cameraId: id, endedAt: null }, data: { endedAt: now },
        });
      }
    });
  }
}
