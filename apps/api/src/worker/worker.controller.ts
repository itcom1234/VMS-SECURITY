import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ClipStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AlertsService } from '../alerts/alerts.service';
import { CreateAlertDto } from '../alerts/dto/create-alert.dto';
import { WorkerKeyGuard } from './worker-key.guard';
import { IndexClipDto } from './dto/index-clip.dto';

@Controller('worker')
@UseGuards(WorkerKeyGuard)
export class WorkerController {
  constructor(
    private prisma: PrismaService,
    private alerts: AlertsService,
  ) {}

  @Get('cameras')
  listAiCameras() {
    return this.prisma.camera.findMany({
      where: { aiEnabled: true },
      select: {
        id: true,
        name: true,
        mtxPath: true,
        scoreThreshold: true,
        aiEnabled: true,
        recordEnabled: true,
      },
    });
  }

  @Post('alerts')
  ingestAlert(@Body() dto: CreateAlertDto) {
    return this.alerts.createFromWorker(dto);
  }

  @Get('clips/pending')
  pendingClips() {
    return this.prisma.recordingClip.findMany({
      where: { status: ClipStatus.READY },
      orderBy: { startedAt: 'asc' },
      take: 20,
      include: { camera: { select: { id: true, name: true, recordEnabled: true } } },
    });
  }

  @Post('clips/:id/index')
  async indexClip(@Param('id') id: string, @Body() dto: IndexClipDto) {
    const clip = await this.prisma.recordingClip.findUnique({ where: { id } });
    if (!clip) return { indexed: false };
    await this.prisma.visualHit.deleteMany({ where: { clipId: id } });
    let hitCount = 0;
    for (const item of dto.hits) {
      await this.prisma.visualHit.create({
          data: {
            clipId: clip.id,
            cameraId: clip.cameraId,
            observedAt: new Date(clip.startedAt.getTime() + item.offsetMs),
            offsetMs: item.offsetMs,
            upperColor: item.upperColor,
            lowerColor: item.lowerColor,
            hasHat: item.hasHat,
            hatColor: item.hasHat ? item.hatColor : null,
            markings: item.markings,
            thumbnailPath: item.thumbnailPath,
            bbox: item.bbox as object | undefined,
          },
        });
      hitCount += 1;
    }
    await this.prisma.recordingClip.update({
      where: { id },
      data: {
        status: ClipStatus.INDEXED,
        indexedAt: new Date(),
        durationMs: dto.durationMs ?? clip.durationMs,
      },
    });
    return { indexed: true, hits: hitCount, identityClaim: false };
  }
}
