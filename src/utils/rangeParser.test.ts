import test from 'node:test';
import assert from 'node:assert/strict';
import { buildContentDisposition, parseHttpRange } from './rangeParser';

test('parseHttpRange handles absent range header', () => {
  assert.deepEqual(parseHttpRange(undefined, 1000), { hasRange: false });
});

test('parseHttpRange parses explicit start-end range within bounds', () => {
  const res = parseHttpRange('bytes=0-4194303', 54185744);
  assert.deepEqual(res, {
    hasRange: true,
    valid: true,
    start: 0,
    end: 4194303,
    chunkLength: 4194304,
    contentRange: 'bytes 0-4194303/54185744',
  });
});

test('parseHttpRange clamps end beyond totalSize and supports open-ended range', () => {
  const res = parseHttpRange('bytes=50000000-60000000', 54185744);
  assert.deepEqual(res, {
    hasRange: true,
    valid: true,
    start: 50000000,
    end: 54185743,
    chunkLength: 4185744,
    contentRange: 'bytes 50000000-54185743/54185744',
  });

  const openRes = parseHttpRange('bytes=100-', 250);
  assert.deepEqual(openRes, {
    hasRange: true,
    valid: true,
    start: 100,
    end: 249,
    chunkLength: 150,
    contentRange: 'bytes 100-249/250',
  });
});

test('parseHttpRange rejects out-of-bounds or malformed ranges', () => {
  assert.deepEqual(parseHttpRange('bytes=1000-2000', 500), {
    hasRange: true,
    valid: false,
  });
  assert.deepEqual(parseHttpRange('items=0-10', 500), {
    hasRange: true,
    valid: false,
  });
});

test('buildContentDisposition produces ASCII-safe and UTF-8 filename parameters', () => {
  const header = buildContentDisposition('Mon Appli Préférée (1).apk');
  assert.match(header, /^attachment; filename="Mon-Appli-Preferee--1-\.apk"; filename\*=UTF-8''/);
});
