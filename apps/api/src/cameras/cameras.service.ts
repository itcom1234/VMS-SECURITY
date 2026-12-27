import { Injectable, NotFoundException } from '@nestjs/common';
import { CameraStatus, Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { encryptSecret, storeRtsp } from '../common/crypto.util';
import { currentStatus } from './stream-health';
import { MediaMtxService } from '../mediamtx/mediamtx.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCameraDto } from './dto/create-camera.dto';
import { UpdateCameraDto } from './dto/update-camera.dto';
import { OnvifAddCameraDto } from './dto/onvif-add.dto';
import { OnvifDiscoveryService } from './onvif-discovery.service';

function toPublicCamera(
  camera: Prisma.CameraGetPayload<object>,
  mtx: MediaMtxService,
) {
  return {
    id: camera.id,
    name: camera.name,
    aiEnabled: camera.aiEnabled,
    scoreThreshold: camera.scoreThreshold,
    site: camera.site,
    tags: camera.tags,
    mtxPath: camera.mtxPath,
    status: currentStatus(camera),
    checkedAt: camera.checkedAt,
    lastStreamAt: camera.lastStreamAt,
    lastScore: camera.lastScore,
    recordEnabled: camera.recordEnabled,
    hlsUrl: mtx.hlsUrl(camera.mtxPath),
    webrtcUrl: mtx.webrtcUrl(camera.mtxPath),
    createdAt: camera.createdAt,
    updatedAt: camera.updatedAt,
  };
}

@Injectable()
export class CamerasService {
  constructor(
    private prisma: PrismaService,
    private mtx: MediaMtxService,
    private onvif: OnvifDiscoveryService,
  ) {}

  async findAll() {
    const cameras = await this.prisma.camera.findMany({
      orderBy: { name: 'asc' },
    });
    return cameras.map((c) => toPublicCamera(c, this.mtx));
  }

  async findOne(id: string) {
    const camera = await this.prisma.camera.findUnique({ where: { id } });
    if (!camera) throw new NotFoundException('Camera not found');
    return toPublicCamera(camera, this.mtx);
  }

  async createFromOnvif(dto: OnvifAddCameraDto) {
    const discovered = await this.onvif.discover(dto);
    const token =
      dto.profileToken ??
      discovered.suggestedProfileToken ??
      discovered.profiles[0]?.token;
    if (!token) {
      throw new NotFoundException('No ONVIF media profile available');
    }
    let rtspUrl =
      discovered.profiles.find((p) => p.token === token)?.rtspUrl ?? null;
    if (!rtspUrl) {
      rtspUrl = await this.onvif.rtspUrlForProfile(dto, token);
    }
    const defaultName =
      dto.name ||
      [discovered.device.manufacturer, discovered.device.model]
        .filter(Boolean)
        .join(' ') ||
      `Camera ${dto.host}`;
    return this.create({
      name: defaultName,
      rtspUrl,
      username: dto.username,
      password: dto.password,
      aiEnabled: dto.aiEnabled,
      scoreThreshold: dto.scoreThreshold,
      recordEnabled: dto.recordEnabled,
      site: dto.site ?? dto.host,
      tags: dto.tags,
    });
  }

  async create(dto: CreateCameraDto) {
    const id = randomUUID();
    const mtxPath = `cam-${id.slice(0, 8)}`;
    const passwordEnc = dto.password
      ? encryptSecret(dto.password)
      : undefined;

    const camera = await this.prisma.camera.create({
      data: {
        id,
        name: dto.name,
        rtspUrl: storeRtsp(dto.rtspUrl),
        username: dto.username,
        passwordEnc,
        aiEnabled: dto.aiEnabled ?? true,
        scoreThreshold: dto.scoreThreshold ?? 0.65,
        recordEnabled: dto.recordEnabled ?? false,
        site: dto.site,
        tags: dto.tags,
        mtxPath,
      },
    });

    return toPublicCamera(camera, this.mtx);
  }

  async update(id: string, dto: UpdateCameraDto) {
    const existing = await this.prisma.camera.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Camera not found');

    // Never forward saved credentials to a replacement address.
    const replace = dto.rtspUrl !== undefined;
    const changed = replace || dto.username !== undefined || dto.password !== undefined;

    const camera = await this.prisma.camera.update({
      where: { id },
      data: {
        name: dto.name,
        rtspUrl: replace ? storeRtsp(dto.rtspUrl!) : undefined,
        username: dto.username ?? (replace ? null : undefined),
        passwordEnc: dto.password ? encryptSecret(dto.password)
          : replace || dto.password !== undefined ? null : undefined,
        ...(changed && {
          sourceRevision: { increment: 1 },
          status: CameraStatus.UNKNOWN,
          checkedAt: null, lastStreamAt: null, failureSince: null, receivedBytes: null,
        }),
        aiEnabled: dto.aiEnabled,
        scoreThreshold: dto.scoreThreshold,
        recordEnabled: dto.recordEnabled,
        site: dto.site,
        tags: dto.tags,
      },
    });

    return toPublicCamera(camera, this.mtx);
  }

  async remove(id: string) {
    const camera = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.camera.updateMany({
        where: { id }, data: { sourceRevision: { increment: 1 } },
      });
      if (!locked.count) throw new NotFoundException('Camera not found');
      await tx.streamIncident.updateMany({
        where: { cameraId: id, endedAt: null }, data: { endedAt: new Date(), removed: true },
      });
      return tx.camera.delete({ where: { id } });
    });
    await this.mtx.removePath(camera.mtxPath);
    return { deleted: true };
  }
}