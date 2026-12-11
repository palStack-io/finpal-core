/**
 * Every timezone the browser knows, UTC first (roadmap 4k PR 2a: the timezone decides when the weekly report
 * arrives). The stored zone is always included, even when this runtime does not list it, so a select never falls back
 * to its first option and a save never overwrites the person's zone with one they did not choose.
 */
const FALLBACK = [
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Sao_Paulo',
  'Europe/London', 'Europe/Madrid', 'Europe/Paris', 'Europe/Berlin', 'Africa/Lagos', 'Asia/Dubai', 'Asia/Kolkata',
  'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland',
];

export function timezoneOptions(current?: string | null): string[] {
  let all: string[] = FALLBACK;
  try {
    const listed = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone');
    if (listed && listed.length) all = listed;
  } catch {
    // An old runtime without Intl.supportedValuesOf keeps the short list.
  }
  const zones = ['UTC', ...all.filter((z) => z !== 'UTC')];
  if (current && !zones.includes(current)) zones.splice(1, 0, current);
  return zones;
}
