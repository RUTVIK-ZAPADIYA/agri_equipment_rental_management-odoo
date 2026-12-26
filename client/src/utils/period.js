// Dates are ISO days in India time, matching the reports API.
const dayMs = 86400000;
export const today = () =>
  new Date(Date.now() + 19800000).toISOString().slice(0, 10);
export const addDays = (day, count) =>
  new Date(Date.parse(day) + count * dayMs).toISOString().slice(0, 10);
export const daysBetween = (from, to) =>
  Math.round((Date.parse(to) - Date.parse(from)) / dayMs) + 1;
const pad = (n) => String(n).padStart(2, '0');

export function currentYear(startMonth, day = today()) {
  const [year, month] = day.split('-').map(Number);
  return month >= startMonth ? year : year - 1;
}
export function yearRange(year, startMonth, day = today()) {
  const from = `${year}-${pad(startMonth)}-01`;
  const end = addDays(`${year + 1}-${pad(startMonth)}-01`, -1);
  return { from, to: end > day ? day : end };
}
export const yearLabel = (year, startMonth) =>
  startMonth === 1 ? `FY ${year}` : `FY ${year}–${String(year + 1).slice(2)}`;

// Indian cropping seasons.
const seasons = [
  { name: 'Kharif', start: 6, end: 10 },
  { name: 'Rabi', start: 11, end: 3 },
  { name: 'Zaid', start: 4, end: 5 },
];
export function seasonRange(day = today()) {
  const [year, month] = day.split('-').map(Number);
  const season = seasons.find((s) =>
    s.start <= s.end
      ? month >= s.start && month <= s.end
      : month >= s.start || month <= s.end,
  );
  const from = season.start > month ? year - 1 : year;
  return {
    name: season.name,
    from: `${from}-${pad(season.start)}-01`,
    to: day,
  };
}
export function presetRange(preset, { year, yearStart } = {}, day = today()) {
  if (preset === 'today') return { from: day, to: day };
  if (preset === 'week')
    return {
      from: addDays(day, -((new Date(day).getUTCDay() + 6) % 7)),
      to: day,
    };
  if (preset === 'month') return { from: day.slice(0, 8) + '01', to: day };
  if (preset === 'season') return seasonRange(day);
  return yearRange(year, yearStart, day);
}
export function previousRange({ from, to }) {
  const length = daysBetween(from, to);
  return { from: addDays(from, -length), to: addDays(from, -1) };
}
function isoWeek(day) {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
  const year = date.getUTCFullYear();
  return `${year}-W${pad(Math.ceil(((date - Date.UTC(year, 0, 1)) / dayMs + 1) / 7))}`;
}
const bucket = { day: (d) => d, week: isoWeek, month: (d) => d.slice(0, 7) };
// Quiet days are real zeros: include them so a chart never joins across gaps.
export function fillPeriods(rows, period, { from, to }, blank) {
  if (!bucket[period]) return rows;
  const found = new Map(rows.map((r) => [r.period, r]));
  const keys = new Set();
  for (let day = from; day <= to; day = addDays(day, 1))
    keys.add(bucket[period](day));
  return Array.from(keys, (key) => found.get(key) || { ...blank, period: key });
}
export function periodLabel(key) {
  if (/^\d{4}-\d\d$/.test(key))
    return new Date(key + '-01').toLocaleDateString('en-IN', {
      month: 'short',
      year: '2-digit',
      timeZone: 'UTC',
    });
  if (/^\d{4}-\d\d-\d\d$/.test(key))
    return new Date(key).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
  return key.replace(/^\d{4}-W/, 'Wk ');
}
