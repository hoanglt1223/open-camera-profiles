// SPDX-FileCopyrightText: Open Camera contributors
// SPDX-License-Identifier: Apache-2.0

/** Brands that ship under one Build.BRAND or another; matches ProfileResolver in the app. */
const FAMILIES = [['xiaomi', 'redmi', 'poco'], ['vivo', 'iqoo']];

export const normalize = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

export function brandKey(brand) {
  const n = normalize(brand);
  return FAMILIES.find((f) => f.includes(n))?.[0] ?? n;
}

const shortText = (v) => typeof v === 'string' && v.length >= 1 && v.length <= 128 && /^[\x20-\x7e]+$/.test(v);

/** Returns a reason the report is rejected, or null when it is acceptable. */
export function checkReport(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return 'report must be an object';
  if (r.reportVersion !== 1) return 'unsupported reportVersion';
  const b = r.build;
  if (!b || typeof b !== 'object') return 'missing build';
  for (const k of ['brand', 'device', 'model']) {
    if (!shortText(b[k])) return `build.${k} must be 1-128 printable ASCII characters`;
  }
  if (!normalize(b.brand) || !normalize(b.device)) return 'build.brand and build.device need letters or digits';
  const auto = r.auto;
  if (!auto || typeof auto !== 'object' || !Array.isArray(auto.cameras)) return 'missing auto.cameras';
  if (auto.cameras.length > 64) return 'too many cameras';
  if (r.selfTest !== undefined && (!Array.isArray(r.selfTest) || r.selfTest.length > 32)) {
    return 'selfTest must be a list of at most 32 entries';
  }
  return null;
}

const union = (...lists) => [...new Set(lists.flat().filter(Boolean))];

/** One line per tested stop, e.g. "0.6 (id 3): colour, chroma 5.2". */
export function selfTestSummary(r) {
  return (r.selfTest || []).map((t) => {
    const where = `${t.label} (id ${t.cameraId}${t.zoom && t.zoom !== 1 ? ` x${t.zoom}` : ''})`;
    if (!t.opened) return `${where}: not opened${t.error ? ` (${t.error})` : ''}`;
    const look = t.colour === true ? 'colour' : t.colour === false ? 'MONO/GREY' : 'no frame';
    return `${where}: ${look}${typeof t.chroma === 'number' ? `, chroma ${t.chroma}` : ''}`;
  });
}

/** True when every stop opened and gave a colour frame. */
export const selfTestPassed = (r) =>
  Array.isArray(r.selfTest) && r.selfTest.length > 0 && r.selfTest.every((t) => t.opened && t.colour === true);

/**
 * Measured profile for data/<brand>/<device>.json from a report's scanned `auto` profile.
 * Keeps the identity fields (name, aliases, year, match codes) of an existing profile.
 */
export function toProfile(report, existing, { verified = false, reportId, today }) {
  const b = report.build;
  const brand = brandKey(b.brand);
  const device = normalize(b.device);
  const auto = report.auto;
  const prev = existing || {};
  const notes = [
    `Measured from a device report (${b.brand} ${b.model}, Open Camera ${report.app?.versionName ?? '?'}).`,
    ...selfTestSummary(report).map((l) => `Self-test ${l}.`),
  ].join(' ');
  const profile = {
    schemaVersion: 1,
    id: `${brand}/${device}`,
    name: prev.name || `${b.brand} ${b.model} (${b.device})`,
    aliases: prev.aliases,
    year: prev.year,
    match: {
      brand,
      device: union(prev.match?.device, [b.device]),
      model: union(prev.match?.model, [b.model]),
    },
    cameras: auto.cameras,
    zoomStops: auto.zoomStops,
    quirks: auto.quirks || [],
    knownBugs: prev.knownBugs || [],
    source: verified ? 'verified' : 'community',
    testedBuilds: union(prev.testedBuilds, [b.fingerprint]),
    notes,
    provenance: {
      importedFrom: `Open Camera device report ${reportId}`,
      sources: prev.provenance?.sources,
      auditDate: today,
    },
  };
  for (const k of Object.keys(profile)) if (profile[k] === undefined) delete profile[k];
  if (!profile.provenance.sources) delete profile.provenance.sources;
  return profile;
}

export function reportPath(r) {
  return `reports/${brandKey(r.build.brand)}/${normalize(r.build.device)}/${normalize(r.build.model) || 'model'}.json`;
}
