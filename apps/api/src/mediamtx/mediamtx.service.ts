import { Injectable, Logger } from '@nestjs/common';

export type PathSample = { ready: boolean; bytesReceived: number };

@Injectable()
export class MediaMtxService {
  private readonly logger = new Logger(MediaMtxService.name);
  private readonly baseUrl =
    process.env.MTX_API_URL ?? 'http://localhost:9997';

  private request(path: string, method = 'GET', body?: string) {
    const password = process.env.MTX_API_PASSWORD;
    const headers = new Headers({ 'Content-Type': 'application/json' });
    if (password) {
      headers.set('Authorization', `Basic ${Buffer.from(`vms:${password}`).toString('base64')}`);
    }
    return fetch(`${this.baseUrl}/v3/${path}`, {
      method, headers, body, redirect: 'error', signal: AbortSignal.timeout(4000),
    });
  }

  async samples(): Promise<Map<string, PathSample>> {
    const paths = new Map<string, PathSample>();
    let pages = 1;
    for (let page = 0; page < pages; page++) {
      const res = await this.request(`paths/list?page=${page}&itemsPerPage=500`);
      if (!res.ok) throw new Error('MediaMTX status unavailable');
      const { items, pageCount } = await res.json();
      if (!Array.isArray(items) || !Number.isSafeInteger(pageCount) || pageCount < 0) {
        throw new Error('Invalid MediaMTX page');
      }
      if (page === 0) pages = pageCount;
      for (const item of items) {
        if (typeof item.name !== 'string' || typeof item.ready !== 'boolean' ||
            !Number.isSafeInteger(item.bytesReceived) || item.bytesReceived < 0) {
          throw new Error('Invalid MediaMTX stream');
        }
        // Only explicit RTSP sources count, never a wildcard publisher.
        if (item.confName === item.name && item.source?.type === 'rtspSource') {
          paths.set(item.name, { ready: item.ready, bytesReceived: item.bytesReceived });
        }
      }
    }
    return paths;
  }

  async provisionPath(mtxPath: string, source: string): Promise<void> {
    const res = await this.request(
      `config/paths/replace/${encodeURIComponent(mtxPath)}`,
      'POST',
      JSON.stringify({ source, sourceOnDemand: false }),
    );
    if (!res.ok) throw new Error('Cannot provision MediaMTX path');
  }

  async removePath(mtxPath: string): Promise<void> {
    try {
      const res = await this.request(`config/paths/delete/${encodeURIComponent(mtxPath)}`, 'DELETE');
      if (!res.ok && res.status !== 404) throw new Error();
    } catch {
      this.logger.warn(`Could not remove MediaMTX path ${mtxPath}`);
    }
  }

  hlsUrl(mtxPath: string): string {
    const publicBase =
      process.env.MTX_HLS_PUBLIC_URL ?? 'http://localhost:8888';
    return `${publicBase.replace(/\/$/, '')}/${mtxPath}/index.m3u8`;
  }

  webrtcUrl(mtxPath: string): string {
    const publicBase =
      process.env.MTX_WEBRTC_PUBLIC_URL ?? 'http://localhost:8889';
    return `${publicBase.replace(/\/$/, '')}/${mtxPath}`;
  }
}