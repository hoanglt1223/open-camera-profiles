// SPDX-FileCopyrightText: Open Camera contributors
// SPDX-License-Identifier: Apache-2.0

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { brandKey, checkReport, reportPath, selfTestPassed, toProfile } from '../lib/report.js';

const gauguin = JSON.parse(readFileSync(new URL('../../../data/xiaomi/gauguin.json', import.meta.url)));

const report = (over = {}) => ({
  reportVersion: 1,
  app: { versionName: '0.1.0-beta9', versionCode: 9 },
  build: { brand: 'POCO', device: 'klee', model: '2511FPC34G', fingerprint: 'POCO/klee_global/klee:16/x', sdk: 36 },
  auto: { cameras: gauguin.cameras, zoomStops: gauguin.zoomStops, quirks: gauguin.quirks },
  selfTest: [
    { label: '0.6', cameraId: '3', opened: true, colour: true, chroma: 5.1 },
    { label: '1x', cameraId: '0', opened: true, colour: true, chroma: 6.3 },
  ],
  ...over,
});

test('accepts a well-formed report and files it under the brand family', () => {
  assert.equal(checkReport(report()), null);
  assert.equal(brandKey('Redmi'), 'xiaomi');
  assert.equal(brandKey('iQOO'), 'vivo');
  assert.equal(reportPath(report()), 'reports/xiaomi/klee/2511fpc34g.json');
});

test('rejects malformed reports', () => {
  assert.match(checkReport(null), /object/);
  assert.match(checkReport(report({ reportVersion: 2 })), /reportVersion/);
  assert.match(checkReport(report({ build: { brand: 'POCO', device: '', model: 'x' } })), /device/);
  assert.match(checkReport(report({ build: { brand: 'POCO', device: 'k\u00e9', model: 'x' } })), /device/);
  assert.match(checkReport(report({ auto: {} })), /cameras/);
  assert.match(checkReport(report({ selfTest: 'yes' })), /selfTest/);
});

test('builds a measured profile that keeps the catalog identity', () => {
  const catalog = {
    name: 'POCO X8 Pro / REDMI Turbo 5 (klee)',
    aliases: ['POCO X8 Pro'],
    year: 2026,
    match: { brand: 'xiaomi', device: ['klee'], model: ['2511FRT34C'] },
    provenance: { importedFrom: 'specs', sources: ['https://example.com/spec'] },
  };
  const p = toProfile(report(), catalog, { reportId: 'r1', today: '2026-12-28' });
  assert.equal(p.id, 'xiaomi/klee');
  assert.equal(p.source, 'community');
  assert.equal(p.name, catalog.name);
  assert.deepEqual(p.match.model, ['2511FRT34C', '2511FPC34G']);
  assert.deepEqual(p.zoomStops, gauguin.zoomStops);
  assert.equal(p.lenses, undefined);
  assert.match(p.notes, /0\.6 \(id 3\): colour/);
  assert.equal(p.provenance.importedFrom, 'Open Camera device report r1');
});

test('verified needs every stop open and in colour', () => {
  assert.equal(selfTestPassed(report()), true);
  assert.equal(selfTestPassed(report({ selfTest: [{ label: '1x', cameraId: '0', opened: true, colour: false }] })), false);
  assert.equal(selfTestPassed(report({ selfTest: [] })), false);
});
