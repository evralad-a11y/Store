import test from 'node:test';
import assert from 'node:assert/strict';
import { buildZipBuffer, crc32Buffer } from './zipArchive';

test('crc32Buffer computes standard IEEE CRC-32 checksum', () => {
  const checksum = crc32Buffer(Buffer.from('123456789', 'utf8'));
  assert.equal(checksum, 0xcbf43926);
});

test('buildZipBuffer produces valid PKZIP headers and preserves folder paths', () => {
  const html = Buffer.from('<!doctype html><html><body>AppStore Pro</body></html>', 'utf8');
  const img = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

  const zip = buildZipBuffer([
    { name: 'site-html/index.html', data: html },
    { name: 'site-html/assets/logo.jpg', data: img },
  ]);

  // Starts with Local File Header signature PK\x03\x04
  assert.equal(zip.readUInt32LE(0), 0x04034b50);

  // Ends with End of Central Directory signature PK\x05\x06 and entry count = 2
  const eocdOffset = zip.length - 22;
  assert.equal(zip.readUInt32LE(eocdOffset), 0x06054b50);
  assert.equal(zip.readUInt16LE(eocdOffset + 8), 2);
  assert.equal(zip.readUInt16LE(eocdOffset + 10), 2);

  // Both paths and contents are stored verbatim
  assert.ok(zip.includes(Buffer.from('site-html/index.html', 'utf8')));
  assert.ok(zip.includes(Buffer.from('site-html/assets/logo.jpg', 'utf8')));
  assert.ok(zip.includes(html));
  assert.ok(zip.includes(img));
});
