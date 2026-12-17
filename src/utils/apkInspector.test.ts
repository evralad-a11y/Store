import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectApkFileMetadata } from './apkInspector';

test('inspectApkFileMetadata extracts app name, version, clean filename, and package ID immediately', () => {
  const info = inspectApkFileMetadata('Mon_Super-Jeu-v2.4.1.apk', 48 * 1024 * 1024, 'Atelier Nord');
  assert.equal(info.apkFileName, 'Mon_Super-Jeu-v2.4.1.apk');
  assert.equal(info.guessedName, 'Mon Super Jeu');
  assert.equal(info.guessedVersion, '2.4.1');
  assert.equal(info.fileSizeMb, 48);
  assert.equal(info.guessedPackageName, 'com.atelier_nord.mon_super_jeu');
  assert.equal(info.fallbackSha256.length, 64);
});

test('inspectApkFileMetadata handles filenames without version numbers or with spaces', () => {
  const info = inspectApkFileMetadata('Signal Pro Final.apk', 512 * 1024, 'Studio');
  assert.equal(info.apkFileName, 'Signal-Pro-Final.apk');
  assert.equal(info.guessedName, 'Signal Pro Final');
  assert.equal(info.guessedVersion, null);
  assert.equal(info.fileSizeMb, 0.5);
});
