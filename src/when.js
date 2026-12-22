// "2026-12-24 18:00" in a time zone -> milliseconds. Returns undefined for anything else.
export function parseLocal(s, timeZone) {
  const m = String(s ?? '').trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?$/);
  if (!m) return undefined;
  const [, y, mo, d, h = '12', mi = '00'] = m;
  const guess = Date.UTC(+y, +mo - 1, +d, +h, +mi);
  // Find the zone's offset at that moment and correct for it (twice, for the rare DST edge).
  let t = guess;
  for (let i = 0; i < 2; i++) t = guess - offset(t, timeZone);
  return t;
}

function offset(at, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(at).map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return asUtc - Math.floor(at / 1000) * 1000;
}
