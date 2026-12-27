import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createReadStream, existsSync } from 'fs';
import { PrismaService } from '../prisma/prisma.service';
import {
  applySearch,
  MAX_SEARCH_CAMERAS,
  MARKINGS,
  normalizeFilters,
  SearchQueryError,
  UPPER_COLORS,
} from './search-query';

@Injectable()
export class SearchService {
  constructor(private prisma: PrismaService) {}

  vocabulary() {
    return {
      upperColors: UPPER_COLORS,
      markings: MARKINGS,
      maxCameras: MAX_SEARCH_CAMERAS,
      identityClaim: false,
      note: 'Results describe clothing color, hats, and other visible markings. They are not identity matches.',
    };
  }

  async search(query: Record<string, string | undefined>) {
    let filters;
    try {
      filters = normalizeFilters(query);
    } catch (err) {
      if (err instanceof SearchQueryError) {
        throw new BadRequestException(err.message);
      }
      throw err;
    }

    let cameraIds = filters.cameraIds;
    if (!cameraIds.length) {
      const recorded = await this.prisma.camera.findMany({
        where: {
          OR: [{ recordEnabled: true }, { clips: { some: {} } }],
        },
        select: { id: true },
        orderBy: { name: 'asc' },
      });
      cameraIds = recorded.map((c) => c.id);
      if (cameraIds.length > MAX_SEARCH_CAMERAS) {
        throw new BadRequestException(
          `Select at most ${MAX_SEARCH_CAMERAS} cameras for one search`,
        );
      }
    }

    const where: Prisma.VisualHitWhereInput = {
      cameraId: cameraIds.length ? { in: cameraIds } : undefined,
      ...(filters.from || filters.to
        ? {
            observedAt: {
              gte: filters.from,
              lte: filters.to,
            },
          }
        : {}),
    };

    const hits = await this.prisma.visualHit.findMany({
      where,
      include: {
        camera: { select: { id: true, name: true, site: true } },
        clip: { select: { id: true, startedAt: true, durationMs: true } },
      },
      orderBy: { observedAt: 'asc' },
      take: 2000,
    });

    const mapped = hits.map((hit) => ({
      ...hit,
      markings: hit.markings,
    }));
    const results = applySearch(mapped, { ...filters, cameraIds });
    return {
      identityClaim: false,
      camerasSearched: cameraIds.length,
      total: results.length,
      items: results.map((hit) => ({
        id: hit.id,
        clipId: hit.clipId,
        cameraId: hit.cameraId,
        cameraName: hit.camera.name,
        site: hit.camera.site,
        observedAt: hit.observedAt,
        offsetMs: hit.offsetMs,
        upperColor: hit.upperColor,
        lowerColor: hit.lowerColor,
        hasHat: hit.hasHat,
        markings: hit.markings,
        thumbnailUrl: `/recordings/hits/${hit.id}/thumbnail`,
        clipUrl: `/recordings/clips/${hit.clipId}/media`,
        identityClaim: false,
      })),
    };
  }

  async clip(id: string) {
    const clip = await this.prisma.recordingClip.findUnique({
      where: { id },
      include: { camera: { select: { id: true, name: true } } },
    });
    if (!clip) throw new NotFoundException('Clip not found');
    return clip;
  }

  async clipStream(id: string) {
    const clip = await this.clip(id);
    if (!existsSync(clip.filePath)) throw new NotFoundException('Clip file missing');
    return { clip, stream: createReadStream(clip.filePath) };
  }

  async thumbnailStream(hitId: string) {
    const hit = await this.prisma.visualHit.findUnique({ where: { id: hitId } });
    if (!hit?.thumbnailPath || !existsSync(hit.thumbnailPath)) {
      throw new NotFoundException('Thumbnail not found');
    }
    return createReadStream(hit.thumbnailPath);
  }
}
