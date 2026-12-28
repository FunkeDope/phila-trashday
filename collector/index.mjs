// Writes closures.json from OEM's alerts.
//
//   node collector/index.mjs --out closures.json --previous https://…/data/closures.json
//
// If the feed can't be read, it keeps the closures from the last published
// file and leaves lastSuccessAt alone, so the page can tell its information
// is old. It never reports a failure as "no closures".

import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { classify } from '../site/alerts/classify.js';
import { closuresFile, SCHEMA_VERSION } from '../site/alerts/closures.js';
import { fetchAlerts } from '../site/alerts/oem.js';

export async function collect({ now, readAlerts, readPrevious, warn }) {
  try {
    return closuresFile(classify(await readAlerts(), now), now);
  } catch (err) {
    warn(`OEM alerts not read: ${err.message}`);
  }

  let previous;
  try {
    previous = await readPrevious();
    if (previous?.schemaVersion !== SCHEMA_VERSION || !Array.isArray(previous.closures)) {
      throw new Error('unexpected format');
    }
  } catch (err) {
    warn(`last published closures not read: ${err.message}`);
    previous = null;
  }
  return {
    ...closuresFile(previous?.closures ?? [], now),
    sources: { oem: { ok: false, lastSuccessAt: previous?.sources?.oem?.lastSuccessAt ?? null } },
  };
}

export async function readPublished(url, fetchFn = fetch) {
  if (!url) {
    throw new Error('no address given');
  }
  const res = await fetchFn(url, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  if (!res.ok) {
    throw new Error(`answered ${res.status}`);
  }
  return res.json();
}

async function main() {
  const { values } = parseArgs({
    options: { out: { type: 'string', default: 'closures.json' }, previous: { type: 'string', default: '' } },
  });
  const result = await collect({
    now: Date.now(),
    readAlerts: () => fetchAlerts(),
    readPrevious: () => readPublished(values.previous),
    // GitHub Actions shows this as an annotation on the run.
    warn: (message) => console.log(`::warning::${message.replace(/[\r\n]+/g, ' ')}`),
  });
  await writeFile(values.out, `${JSON.stringify(result, null, 2)}\n`);
  console.log(`OEM ${result.sources.oem.ok ? 'read' : 'failed'}, ${result.closures.length} closures`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
