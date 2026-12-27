import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildRtspSource, encryptSecret, previewRtsp, storeRtsp } from '../common/crypto.util';
import { MediaMtxService } from '../mediamtx/mediamtx.service';
import { PrismaService } from '../prisma/prisma.service';
import { currentStatus, measure, POLL_MS } from './stream-health';
import { StreamMonitor } from './stream-monitor.service';
import { IncidentsController } from './incidents.controller';
import { CamerasService } from './cameras.service';
import { OnvifDiscoveryService } from './onvif-discovery.service';

const empty = { status: 'UNKNOWN' as const, checkedAt: null, receivedBytes: null, failureSince: null };
const sample = (ready: boolean, bytesReceived = 0) => ({ ready, bytesReceived });
const tick = (n: number) => new Date(n * POLL_MS);

test('ready requires progress; stalls debounce and counter resets re-baseline', () => {
  const first = measure(empty, sample(true, 10), tick(1));
  assert.equal(first.status, 'CHECKING');
  const live = measure(first, sample(true, 20), tick(2));
  assert.equal(live.status, 'STREAMING');
  const stalled = measure(live, sample(true, 20), tick(3));
  assert.equal(stalled.status, 'CHECKING');
  const down = measure(stalled, sample(true, 20), tick(5));
  assert.equal(down.status, 'OFFLINE');
  assert.deepEqual(down.failureSince, tick(3));
  const reset = measure(down, sample(true, 2), tick(6));
  assert.equal(reset.status, 'CHECKING');
  assert.equal(measure(reset, sample(true, 3), tick(7)).status, 'STREAMING');
});

test('stale checks and a single failed sample never confirm an outage', () => {
  const waiting = measure(empty, sample(false), tick(1));
  assert.equal(waiting.status, 'CHECKING');
  assert.equal(measure(waiting, sample(true, 23), tick(2)).status, 'STREAMING');
  assert.equal(currentStatus(waiting, tick(5).getTime()), 'UNKNOWN');
  const afterGap = measure(waiting, sample(false), tick(6));
  assert.equal(afterGap.status, 'CHECKING');
  assert.deepEqual(afterGap.failureSince, tick(6));
});

test('RTSP storage, previews and failures do not expose secrets', () => {
  const raw = 'rtsp://name:private@device/path?ticket=private';
  const stored = storeRtsp(raw);
  assert.ok(!stored.includes('private'));
  assert.equal(previewRtsp(raw), 'rtsp://device/…');
  assert.equal(buildRtspSource(stored), raw);
  assert.equal(buildRtspSource('rtsp://device/live', 'a@b', encryptSecret('p%40')),
    'rtsp://a%40b:p%2540@device/live');
  assert.throws(() => storeRtsp('http://private'), /valid RTSP/);
});

test('MediaMTX reads all pages, rejects corrupt snapshots and ignores wildcard publishers', async (t) => {
  const service = new MediaMtxService();
  const path = { name: 'cam', confName: 'cam', ready: true, bytesReceived: 1, source: { type: 'rtspSource' } };
  const responses = [
    { pageCount: 2, items: [{ ...path, name: 'other', confName: 'all_others' }] },
    { pageCount: 2, items: [path] },
    { pageCount: 1, items: [{ ...path, ready: null }] },
  ];
  t.mock.method(globalThis, 'fetch', async () => Response.json(responses.shift()));
  assert.deepEqual(await service.samples(), new Map([['cam', sample(true, 1)]]));
  await assert.rejects(service.samples(), /Invalid MediaMTX/);
});

test('PostgreSQL: outage, concurrent polls, restart, acknowledgement, recovery and removal',
  { skip: !process.env.TEST_DATABASE_URL }, async (t) => {
    const db = new PrismaService({ datasourceUrl: process.env.TEST_DATABASE_URL });
    t.after(() => db.$disconnect());
    assert.equal(await db.camera.count(), 0, 'Use an empty, migrated test database');
    const media = new MediaMtxService();
    const cameras = new CamerasService(db, media, new OnvifDiscoveryService());
    const log = new IncidentsController(db);
    const monitor = new StreamMonitor(db, media);
    const name = `fixture-${Date.now()}`;
    const user = await db.user.create({ data: { name, email: `${name}@example.test`, passwordHash: '-' } });
    const camera = await cameras.create({ name, rtspUrl: 'rtsp://test.invalid/control' });
    t.after(async () => {
      await db.streamIncident.deleteMany({ where: { cameraName: name } });
      await db.camera.deleteMany({ where: { id: camera.id } });
      await db.user.delete({ where: { id: user.id } });
    });
    const filter = { cameraId: camera.id, page: 1 };
    const paths = new Map([[camera.mtxPath, sample(false)]]);
    t.mock.method(media, 'samples', async () => paths);
    t.mock.method(media, 'provisionPath', async () => {});
    t.mock.method(media, 'removePath', async () => {});
    assert.equal(camera.status, 'UNKNOWN');
    assert.ok(!('rtspUrl' in camera));
    async function confirm(instance: StreamMonitor) {
      await instance.poll();
      await instance.poll();
      await db.camera.update({ where: { id: camera.id }, data: { failureSince: new Date(Date.now() - 15_000) } });
      await Promise.all([instance.poll(), instance.poll()]);
    }
    await confirm(monitor);
    const open = await log.list({ ...filter, state: 'open' });
    assert.equal(open.total, 1);
    const id = open.items[0].id;
    const response = await log.acknowledge(id, { user: { userId: user.id } });
    assert.deepEqual(await log.acknowledge(id, { user: { userId: 'different' } }), response);
    const restarted = new StreamMonitor(db, media);
    await confirm(restarted);
    assert.equal((await log.list(filter)).total, 1);
    assert.equal((await log.list({ ...filter, ack: 'pending' })).total, 0);
    paths.set(camera.mtxPath, sample(true, 500));
    await restarted.poll();
    assert.equal((await log.list({ ...filter, state: 'recovered' })).items[0].id, id);
    paths.set(camera.mtxPath, sample(false));
    await confirm(restarted);
    assert.equal((await log.list(filter)).total, 2);
    await cameras.remove(camera.id);
    assert.equal(await db.streamIncident.count({ where: { cameraName: name, removed: true } }), 1);
  });
