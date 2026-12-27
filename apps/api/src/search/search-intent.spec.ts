import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSearchIntent } from './search-intent';

test('intent: "topi" maps to wearing a hat', () => {
  const parsed = parseSearchIntent('topi');
  assert.equal(parsed.understood, true);
  assert.equal(parsed.hasHat, true);
  assert.deepEqual(parsed.hatColors, []);
  assert.deepEqual(parsed.upperColors, []);
});

test('intent: "pake topi putih" maps to white hat', () => {
  const parsed = parseSearchIntent('pake topi putih');
  assert.equal(parsed.understood, true);
  assert.equal(parsed.hasHat, true);
  assert.deepEqual(parsed.hatColors, ['white']);
  assert.deepEqual(parsed.upperColors, []);
});

test('intent: English "white hat" matches the same attributes', () => {
  const parsed = parseSearchIntent('white hat');
  assert.equal(parsed.hasHat, true);
  assert.deepEqual(parsed.hatColors, ['white']);
});

test('intent: clothing color stays on upper garment', () => {
  const parsed = parseSearchIntent('baju merah');
  assert.deepEqual(parsed.upperColors, ['red']);
  assert.deepEqual(parsed.hatColors, []);
  assert.equal(parsed.hasHat, undefined);
});

test('intent: hat plus shirt color stay distinct', () => {
  const parsed = parseSearchIntent('topi dan baju merah');
  assert.equal(parsed.hasHat, true);
  assert.deepEqual(parsed.upperColors, ['red']);
  assert.deepEqual(parsed.hatColors, []);
});

test('intent: backpack and hi-vis markings', () => {
  const pack = parseSearchIntent('pakai ransel');
  assert.deepEqual(pack.markings, ['backpack']);
  const vest = parseSearchIntent('rompi hi-vis');
  assert.deepEqual(vest.markings, ['hi_vis']);
});

test('intent: no hat negation', () => {
  const parsed = parseSearchIntent('tanpa topi');
  assert.equal(parsed.hasHat, false);
});

test('intent: irrelevant phrase is not understood', () => {
  const parsed = parseSearchIntent('gajah terbang');
  assert.equal(parsed.understood, false);
  assert.ok(parsed.leftover.includes('gajah'));
});

test('intent: unknown leftover with a known attribute still fails closed', () => {
  const parsed = parseSearchIntent('topi unicorn');
  assert.equal(parsed.understood, false);
});
