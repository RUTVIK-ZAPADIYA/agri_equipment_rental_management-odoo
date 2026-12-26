import * as M from '../../models/index.js';
import { Disruption } from './models.js';
const minute = 60000;
const hour = 60 * minute;
const india = 5.5 * hour;
const usable = ['Available', 'Reserved', 'In Use'];
const same = (a, b) => String(a?._id || a) === String(b?._id || b);
const radians = (degrees) => (degrees * Math.PI) / 180;
function kilometres(a, b) {
  const h =
    Math.sin(radians(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(radians(a.latitude)) *
      Math.cos(radians(b.latitude)) *
      Math.sin(radians(b.longitude - a.longitude) / 2) ** 2;
  // Roads are longer than straight lines.
  return 2 * 6371 * Math.asin(Math.sqrt(h)) * 1.3;
}
const located = (place) =>
  Number.isFinite(place?.latitude) && Number.isFinite(place?.longitude);
/** Minutes between two villages; no village means the yard. Includes the buffer. */
export function travel(from, to, rules) {
  const yard = { latitude: rules.baseLatitude, longitude: rules.baseLongitude };
  const a = from || yard;
  const b = to || yard;
  let minutes = rules.defaultTravelMinutes;
  if (from && to && same(from, to)) minutes = 10;
  else if (located(a) && located(b))
    minutes = (kilometres(a, b) / rules.speedKmh) * 60;
  else {
    // The distance from the yard is known: go by way of it. Zero means not entered.
    const legs = [from, to].filter(Boolean).map((p) => p.distanceKm);
    if (legs.length && legs.every((km) => km > 0))
      minutes = (legs.reduce((x, y) => x + y) / rules.speedKmh) * 60;
  }
  return Math.ceil(minutes) + rules.bufferMinutes;
}
const place = {
  path: 'booking',
  select: 'startAt field farmer',
  populate: ['field', 'farmer'].map((path) => ({
    path,
    select: 'village',
    populate: { path: 'village', select: 'latitude longitude distanceKm' },
  })),
};
/** Assignments per resource, with the time and place of the work itself. */
async function agenda(model, key, ids, from, to, session, ignore) {
  const rows = await model
    .find({
      [key]: { $in: ids },
      status: 'Assigned',
      startAt: { $lt: new Date(+to + 24 * hour) },
      ...(ignore ? { booking: { $ne: ignore } } : {}),
      // Work that should have ended is still holding its machine.
      $or: [
        { endAt: { $gt: new Date(+from - 24 * hour) } },
        { endAt: { $lt: new Date() } },
      ],
    })
    .populate(place)
    .session(session)
    .lean();
  const now = Date.now();
  const calendar = new Map(ids.map((id) => [String(id), []]));
  for (const row of rows)
    calendar.get(String(row[key])).push({
      heldFrom: +row.startAt,
      start: Math.max(+row.startAt, +(row.booking?.startAt || 0)),
      end: +row.endAt < now ? now + 30 * minute : +row.endAt,
      village: row.booking?.field?.village || row.booking?.farmer?.village,
    });
  return calendar;
}
/**
 * Everything that decides who can do a piece of work, loaded once so that many
 * time slots can be tried without asking the database again.
 */
export async function loadPool(
  { categories, needsOperator, from, to, ignore, only },
  session = null,
) {
  const restrict = (ids) => (ids ? { _id: { $in: ids } } : {});
  const machines = await M.Equipment.find({
    deletedAt: null,
    category: { $in: categories },
    ...restrict(only?.machines),
  })
    .select('name code category status engineHours')
    .session(session)
    .lean();
  const operators = needsOperator
    ? await M.Employee.find({
        deletedAt: null,
        jobTitle: 'Operator',
        ...restrict(only?.employees),
      })
        .select('name active user')
        .populate('user', 'active role deletedAt')
        .session(session)
        .lean()
    : [];
  const ids = machines.map((m) => m._id);
  const people = operators.map((o) => o._id);
  const records = await M.MaintenanceRecord.find({
    equipment: { $in: ids },
    status: { $in: ['Reported', 'Planned'] },
  })
    .select('equipment machineDown status dueAt dueHours')
    .session(session)
    .lean();
  const absences = await Disruption.find({
    kind: 'Absence',
    status: 'Active',
    employee: { $in: people },
    endAt: { $gt: from },
    startAt: { $lt: to },
  })
    .session(session)
    .lean();
  const machineAgenda = await agenda(
    M.MachineAssignment,
    'equipment',
    ids,
    from,
    to,
    session,
    ignore,
  );
  const operatorAgenda = await agenda(
    M.OperatorAssignment,
    'employee',
    people,
    from,
    to,
    session,
    ignore,
  );
  return {
    machines,
    operators,
    records,
    absences,
    machineAgenda,
    operatorAgenda,
  };
}
/** Whether one more piece of work fits, travel to and from its neighbours included. */
function fit(list, { startAt, endAt }, village, rules) {
  const start = +startAt;
  const end = +endAt;
  const before = list
    .filter((o) => o.end <= start && start - o.end < 12 * hour)
    .sort((a, b) => b.end - a.end)[0];
  const minutes = travel(before?.village, village, rules);
  const leave = start - minutes * minute;
  for (const o of list) {
    if (o.start < end && o.end > start) return { reason: 'Already booked' };
    if (o.heldFrom < end && o.end > leave)
      return { reason: 'No time to travel between jobs' };
    if (
      o.start >= end &&
      o.start - end < travel(village, o.village, rules) * minute
    )
      return { reason: 'No time to travel to the next job' };
  }
  return { minutes };
}
const indiaDay = (time) => Math.floor((+time + india) / (24 * hour));
const own = (machine, pool) =>
  pool.records.filter((r) => same(r.equipment, machine));
/** The machine cannot work at all, whatever the calendar says. */
export function machineDown(machine, pool) {
  if (!usable.includes(machine.status)) return machine.status;
  if (own(machine, pool).some((r) => r.machineDown))
    return 'Reported as broken down';
}
function machineProblem(machine, window, pool) {
  const down = machineDown(machine, pool);
  if (down) return down;
  if (
    own(machine, pool).some(
      (r) =>
        r.status === 'Planned' &&
        ((r.dueAt && r.dueAt < window.endAt) ||
          (r.dueHours !== undefined && r.dueHours <= machine.engineHours)),
    )
  )
    return 'Service due';
}
/** The operator cannot take this duty, whatever the calendar says. */
export function operatorAway(person, window, pool) {
  if (!person.active) return 'Inactive';
  if (
    !person.user?.active ||
    person.user.deletedAt ||
    person.user.role !== 'Operator'
  )
    return 'No working operator account';
  if (
    pool.absences.some(
      (a) =>
        same(a.employee, person) &&
        a.startAt < window.endAt &&
        a.endAt > window.startAt,
    )
  )
    return 'Absent';
}
function operatorProblem(person, window, pool, rules) {
  const away = operatorAway(person, window, pool);
  if (away) return away;
  const day = indiaDay(window.startAt);
  const planned = pool.operatorAgenda
    .get(String(person._id))
    .filter((o) => indiaDay(o.start) === day)
    .reduce((sum, o) => sum + o.end - o.start, 0);
  // One long booking is allowed; adding it to other work past the limit is not.
  if (
    planned &&
    planned + (window.endAt - window.startAt) > rules.maxDailyHours * hour
  )
    return 'Daily working hours are full';
}
const load = (list, window) =>
  list
    .filter((o) => Math.abs(o.start - window.startAt) < 72 * hour)
    .reduce((sum, o) => sum + o.end - o.start, 0) / hour;
/** Ranks the candidates of one kind and keeps the reason against each other one. */
function rank(candidates, assess, score, prefer = []) {
  const options = candidates.map((row) => {
    const result = assess(row);
    return {
      row,
      id: row._id,
      name: row.code ? `${row.name} (${row.code})` : row.name,
      ok: !result.reason,
      reason: result.reason,
      travelMinutes: result.minutes,
      score: result.reason ? undefined : score(row, result),
    };
  });
  options.sort(
    (a, b) =>
      Number(b.ok) - Number(a.ok) ||
      Number(prefer.includes(String(b.id))) -
        Number(prefer.includes(String(a.id))) ||
      (a.ok ? a.score[0] - b.score[0] || a.score[1] - b.score[1] : 0) ||
      a.name.localeCompare(b.name),
  );
  return options;
}
/** Picks a machine of each needed kind and an operator for one time window. */
export function choose(need, window, pool, rules) {
  const pick = (categories) =>
    rank(
      pool.machines.filter((m) => categories.some((c) => same(c, m.category))),
      (machine) => {
        const reason = machineProblem(machine, window, pool);
        return reason
          ? { reason }
          : fit(
              pool.machineAgenda.get(String(machine._id)),
              window,
              need.village,
              rules,
            );
      },
      (machine, { minutes }) =>
        rules.machineRule === 'nearest'
          ? [minutes, machine.engineHours]
          : [machine.engineHours, minutes],
      need.prefer,
    );
  const machines = need.kinds.map(({ label, categories }) => ({
    label,
    options: pick(categories),
  }));
  const operators = need.needsOperator
    ? rank(
        pool.operators,
        (person) => {
          const reason = operatorProblem(person, window, pool, rules);
          return reason
            ? { reason }
            : fit(
                pool.operatorAgenda.get(String(person._id)),
                window,
                need.village,
                rules,
              );
        },
        (person, { minutes }) => {
          const hours = load(
            pool.operatorAgenda.get(String(person._id)),
            window,
          );
          return rules.operatorRule === 'nearest'
            ? [minutes, hours]
            : [hours, minutes];
        },
        need.prefer,
      )
    : [];
  const missing = machines.find((kind) => !kind.options[0]?.ok);
  const result = { machines, operators };
  if (missing)
    return {
      ...result,
      code: 'NO_MACHINE',
      reason: missing.options.length
        ? `No ${missing.label} is free at this time.`
        : `There is no ${missing.label} in the fleet.`,
    };
  if (need.needsOperator && !operators[0]?.ok)
    return {
      ...result,
      code: 'NO_OPERATOR',
      reason: 'No operator is free at this time.',
    };
  const chosen = [
    ...machines.map((kind) => kind.options[0]),
    ...operators.slice(0, 1),
  ];
  const travelMinutes = Math.max(...chosen.map((c) => c.travelMinutes));
  if (window.startAt - travelMinutes * minute < Date.now())
    return {
      ...result,
      code: 'TOO_LATE',
      reason: 'The start time is too close to reach the field.',
    };
  return {
    ...result,
    ok: true,
    travelMinutes,
    chosen: {
      machines: machines.map((kind) => kind.options[0].row),
      operator: operators[0]?.row,
    },
  };
}
/** The first later time, inside the working day, when everything is free. */
export function nextSlot(need, window, pool, rules, blocked = () => false) {
  const length = window.endAt - window.startAt;
  const last = +window.startAt + rules.searchDays * 24 * hour;
  const step = 30 * minute;
  let start = Math.ceil(Math.max(Date.now(), +window.startAt) / step) * step;
  for (; start <= last; start += step) {
    const opening = (start + india) % (24 * hour);
    const inside =
      opening >= rules.dayStartHour * hour &&
      // Work longer than a day only has to start inside working hours.
      (length >= (rules.dayEndHour - rules.dayStartHour) * hour
        ? opening < rules.dayEndHour * hour
        : opening + length <= rules.dayEndHour * hour);
    if (!inside) continue;
    const slot = { startAt: new Date(start), endAt: new Date(start + length) };
    if (blocked(slot)) continue;
    const found = choose(need, slot, pool, rules);
    if (found.ok) return { ...slot, ...found };
  }
  return null;
}
