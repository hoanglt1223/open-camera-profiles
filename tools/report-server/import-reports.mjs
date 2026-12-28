// SPDX-FileCopyrightText: Open Camera contributors
// SPDX-License-Identifier: Apache-2.0

// Lists device reports in the Blob store and turns chosen ones into data/<brand>/<device>.json.
//   node import-reports.mjs                      list reports
//   node import-reports.mjs --apply <id|all> [--verified] [--delete]
// Needs BLOB_READ_WRITE_TOKEN (vercel env pull .env.local, then `node --env-file=.env.local ...`).
// Review the written files, run tools/validate.py, then commit.

import { list, get, del } from '@vercel/blob';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brandKey, normalize, selfTestPassed, selfTestSummary, toProfile } from './lib/report.js';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const applyArg = args[args.indexOf('--apply') + 1];

async function reports() {
  const out = [];
  let cursor;
  do {
    const page = await list({ prefix: 'reports/', cursor });
    out.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return out;
}

async function read(pathname) {
  const res = await get(pathname, { access: 'private', useCache: false });
  if (!res || res.statusCode !== 200) throw new Error(`cannot read ${pathname}`);
  return JSON.parse(await new Response(res.stream).text());
}

const idOf = (pathname) => pathname.split('/').pop().replace(/\.json$/, '');

const blobs = await reports();
if (!blobs.length) {
  console.log('No reports.');
  process.exit(0);
}
const today = new Date().toISOString().slice(0, 10);
for (const blob of blobs) {
  const id = idOf(blob.pathname);
  if (applyArg && applyArg !== 'all' && applyArg !== id) continue;
  const r = await read(blob.pathname);
  const b = r.build;
  console.log(`\n${id}  ${b.brand} ${b.model} (${b.device}), SDK ${b.sdk}, app ${r.app?.versionName}, ${r.receivedAt}`);
  for (const line of selfTestSummary(r)) console.log(`  ${line}`);
  console.log(`  stops: ${(r.auto.zoomStops || []).map((s) => `${s.label}->${s.cameraId}/${s.mode}`).join(', ') || 'none'}`);
  if (!applyArg) continue;

  const file = join(DATA, brandKey(b.brand), `${normalize(b.device)}.json`);
  const existing = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  const verified = flag('--verified');
  if (verified && !selfTestPassed(r)) {
    console.log('  skipped: --verified needs every stop to open with a colour frame');
    continue;
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(toProfile(r, existing, { verified, reportId: id, today }), null, 2)}\n`);
  console.log(`  wrote ${file}${existing ? ' (updated)' : ' (new)'}`);
  if (flag('--delete')) {
    await del(blob.url);
    console.log('  deleted from the store');
  }
}
