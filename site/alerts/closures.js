// The shape of closures.json. The collector writes it at build time, and the
// page builds the same from the alerts it reads itself.

// The page and the generator (internal/site/closures.go) refuse any other
// version.
export const SCHEMA_VERSION = 1;

// closuresFile returns what closures.json holds after the alerts were read at
// now, in milliseconds.
export function closuresFile(closures, now) {
  const at = new Date(now).toISOString();
  return {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: at,
    sources: { oem: { ok: true, lastSuccessAt: at } },
    closures,
  };
}
