import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applySearch,
  chronological,
  dedupeHits,
  MAX_SEARCH_CAMERAS,
  normalizeFilters,
  SearchQueryError,
  type SearchHit,
} from './search-query';

const cameras = {
  lobby: 'cam-lobby',
  gate: 'cam-gate',
  yard: 'cam-yard',
};

function hit(
  partial: Partial<SearchHit> & Pick<SearchHit, 'id' | 'cameraId' | 'observedAt'>,
): SearchHit {
  return {
    offsetMs: 0,
    upperColor: 'red',
    hasHat: false,
    markings: [],
    ...partial,
  };
}

const fixture: SearchHit[] = [
  hit({
    id: 'a1',
    cameraId: cameras.lobby,
    observedAt: '2026-12-27T01:00:04.000Z',
    upperColor: 'red',
    hasHat: true,
    hatColor: 'white',
    markings: ['hat', 'dark_upper'],
  }),
  hit({
    id: 'a2',
    cameraId: cameras.lobby,
    observedAt: '2026-12-27T01:00:07.000Z',
    upperColor: 'red',
    hasHat: true,
    hatColor: 'white',
    markings: ['hat', 'dark_upper'],
  }),
  hit({
    id: 'b1',
    cameraId: cameras.gate,
    observedAt: '2026-12-27T01:00:02.000Z',
    upperColor: 'black',
    hasHat: true,
    hatColor: 'white',
    markings: ['hat', 'dark_upper'],
  }),
  hit({
    id: 'c1',
    cameraId: cameras.yard,
    observedAt: '2026-12-27T01:00:09.000Z',
    upperColor: 'red',
    hasHat: false,
    markings: ['dark_upper'],
  }),
  hit({
    id: 'd1',
    cameraId: cameras.yard,
    observedAt: '2026-12-27T01:00:11.000Z',
    upperColor: 'blue',
    hasHat: true,
    hatColor: 'green',
    markings: ['hat'],
  }),
];

test('fixture: red or black shirt plus hat matches combination query', () => {
  const filters = normalizeFilters({
    upperColors: 'red,black',
    hasHat: 'true',
  });
  const results = applySearch(fixture, filters);
  assert.deepEqual(
    results.map((r) => r.id),
    ['b1', 'a1'],
  );
});

test('fixture: chronological order merges cameras on one timeline', () => {
  const results = chronological(fixture);
  assert.deepEqual(
    results.map((r) => r.id),
    ['b1', 'a1', 'a2', 'c1', 'd1'],
  );
  assert.equal(results[0].cameraId, cameras.gate);
  assert.equal(results[1].cameraId, cameras.lobby);
});

test('fixture: camera and time filters combine with attributes', () => {
  const filters = normalizeFilters({
    cameraIds: `${cameras.lobby},${cameras.yard}`,
    upperColors: 'red',
    from: '2026-12-27T01:00:00.000Z',
    to: '2026-12-27T01:00:10.000Z',
  });
  const results = applySearch(fixture, filters);
  assert.deepEqual(
    results.map((r) => r.id),
    ['a1', 'c1'],
  );
});

test('fixture: no-result when combination cannot match', () => {
  const filters = normalizeFilters({
    upperColors: 'green',
    hasHat: 'true',
  });
  assert.deepEqual(applySearch(fixture, filters), []);
});

test('fixture: nearby same-camera same-attribute hits are deduped', () => {
  const results = dedupeHits(fixture);
  assert.equal(
    results.some((r) => r.id === 'a2'),
    false,
  );
  assert.equal(
    results.some((r) => r.id === 'a1'),
    true,
  );
});

test('fixture: white hat query keeps chronological cameras and skips green hats', () => {
  const filters = normalizeFilters({
    hasHat: 'true',
    hatColors: 'white',
  });
  const results = applySearch(fixture, filters);
  assert.deepEqual(
    results.map((r) => r.id),
    ['b1', 'a1'],
  );
});

test('fixture: more than 16 cameras is rejected', () => {
  const ids = Array.from({ length: MAX_SEARCH_CAMERAS + 1 }, (_, i) => `cam-${i}`);
  assert.throws(
    () => normalizeFilters({ cameraIds: ids.join(',') }),
    SearchQueryError,
  );
});
