// SPDX-FileCopyrightText: Open Camera contributors
// SPDX-License-Identifier: Apache-2.0

// Receives device reports sent from Open Camera's Settings (user-initiated) and stores them in a
// private Vercel Blob store. Maintainers turn them into profiles with import-reports.mjs.

import { put } from '@vercel/blob';
import { checkReport, reportPath } from '../lib/report.js';

const MAX_BYTES = 64 * 1024;
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 10;
// Per instance only: enough to stop a stuck retry loop, not a determined abuser.
const recent = new Map();

function limited(ip) {
  const now = Date.now();
  const hits = (recent.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  hits.push(now);
  recent.set(ip, hits);
  return hits.length > MAX_PER_WINDOW;
}

const json = (status, body) => Response.json(body, { status });

export async function POST(request) {
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
  if (limited(ip)) return json(429, { error: 'too many reports, try again later' });
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) {
    return json(415, { error: 'expected application/json' });
  }
  const text = await request.text();
  if (text.length > MAX_BYTES) return json(413, { error: 'report too large' });

  let report;
  try {
    report = JSON.parse(text);
  } catch {
    return json(400, { error: 'invalid JSON' });
  }
  const problem = checkReport(report);
  if (problem) return json(400, { error: problem });

  const stored = { ...report, receivedAt: new Date().toISOString() };
  const blob = await put(reportPath(report), JSON.stringify(stored, null, 2), {
    access: 'private',
    addRandomSuffix: true,
    contentType: 'application/json',
  });
  const id = blob.pathname.split('/').pop().replace(/\.json$/, '');
  return json(201, { id });
}

export function GET() {
  return json(200, { service: 'open-camera device reports', accepts: 'POST application/json' });
}
