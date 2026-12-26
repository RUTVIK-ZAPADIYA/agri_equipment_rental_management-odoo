import { afterEach, describe, expect, jest, test } from '@jest/globals';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { effective } from '../../server/src/config/permissions.js';
import { navigationFor } from '../src/navigation/nav';
import { portals, resolve } from '../src/portals/config';
import { Permissions } from '../src/pages/users/Permissions';
import { check } from '../src/portals/operator/WorkForm';
import {
  backoff,
  classify,
  dependants,
  flush,
  overlay,
} from '../src/portals/operator/outbox';
import { group, startBlocker } from '../src/portals/operator/jobView';
import { api } from '../src/services/api';
import { useAuth } from '../src/store/auth';

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});
const canAs = (role) => {
  const list = effective({ role });
  return (p) => list.includes('*') || list.includes(p);
};
describe('portal addresses', () => {
  test.each(Object.entries(portals))('%s opens only %o', (role, { base }) => {
    expect(resolve(role, { pathname: base + '/dashboard' })).toEqual({
      open: true,
    });
    for (const other of Object.values(portals))
      if (other.base !== base)
        expect(resolve(role, { pathname: other.base + '/x' })).toEqual({
          forbidden: true,
        });
    expect(resolve(role, { pathname: '/login' }).redirect).toBe(base + '/');
  });
  test('bookmarks from before the portals keep their page and filters', () =>
    expect(
      resolve('Owner', { pathname: '/bookings', search: '?view=queue' })
        .redirect,
    ).toBe('/owner/bookings?view=queue'));
  test('a similar name is not mistaken for a portal', () =>
    expect(resolve('Owner', { pathname: '/ownership' }).forbidden).toBe(
      undefined,
    ));
});
test('navigation never offers accounts, settings or payroll without permission', () => {
  for (const role of ['Manager', 'Staff', 'Mechanic']) {
    const links = navigationFor(role, canAs(role)).flatMap((g) =>
      g.items.map((i) => i.to),
    );
    expect(links.length).toBeGreaterThan(3);
    expect(links.join()).not.toMatch(/accounts|expenses|payroll|\/audit/);
  }
});

const ok = { status: 200, body: { success: true, data: {} } };
const no = (status, message) => ({
  status,
  body: { success: false, error: { message } },
});
let seq = 0;
const entry = (command, job = 'a', extra = {}) => ({
  seq: ++seq,
  id: 'id-' + seq,
  user: 'me',
  job,
  command,
  data: {},
  occurredAt: '2026-01-01T06:00:00.000Z',
  state: 'waiting',
  attempts: 0,
  nextAt: 0,
  ...extra,
});
function memory(entries) {
  const rows = new Map(entries.map((e) => [e.seq, e]));
  return {
    rows,
    list: async () => [...rows.values()],
    put: async (e) => void rows.set(e.seq, e),
    remove: async (s) => void rows.delete(s),
  };
}
async function run(entries, reply, options = {}) {
  const store = memory(entries);
  const sent = [];
  const send = async (e) => {
    sent.push(e.id);
    return typeof reply === 'function' ? reply(e, sent) : reply;
  };
  const result = await flush({ store, send, user: 'me', ...options });
  return { store, sent, result, left: [...store.rows.values()] };
}
describe('sending saved entries', () => {
  test('goes in order and removes only what was accepted', async () => {
    const list = [entry('start'), entry('progress'), entry('finish')];
    const { sent, left } = await run(list, (e) =>
      e.command === 'finish' ? no(500) : ok,
    );
    expect(sent).toEqual(list.map((e) => e.id));
    expect(left.map((e) => e.command)).toEqual(['finish']);
    expect(left[0]).toMatchObject({ state: 'waiting', attempts: 1 });
  });
  test('a lost connection stops everything and changes nothing', async () => {
    const list = [entry('start'), entry('finish')];
    const { sent, left, result } = await run(list, () => {
      throw new TypeError('Failed to fetch');
    });
    expect(result.stopped).toBe('offline');
    expect(sent).toHaveLength(1);
    expect(left).toEqual(list);
  });
  test('the ID stays the same however often an entry is sent', async () => {
    const list = [entry('start')];
    const first = await run(list, no(503));
    const again = await run(first.left, ok, { now: () => Infinity });
    expect(again.sent).toEqual(first.sent);
    expect(again.left).toEqual([]);
  });
  test('only a clear answer from the server counts as sent', () => {
    expect(classify(ok)).toBe('sent');
    // A hotel or phone-shop login page answers every address with 200.
    expect(classify({ status: 200, body: null })).toBe('offline');
    expect(classify({})).toBe('offline');
    expect(classify(no(401))).toBe('signin');
    expect(classify(no(429))).toBe('retry');
    expect(classify({ status: 404, body: null })).toBe('retry');
    expect(classify(no(409))).toBe('rejected');
  });
  test('a refused step holds later steps and new jobs, and says why', async () => {
    const list = [
      entry('finish', 'a'),
      entry('start', 'b'),
      entry('reportBreakdown', 'b'),
    ];
    const { sent, left } = await run(list, (e) =>
      e.command === 'finish' ? no(409, 'Changed by the office.') : ok,
    );
    expect(sent).toEqual([list[0].id, list[2].id]);
    expect(left[0]).toMatchObject({
      state: 'rejected',
      error: 'Changed by the office.',
    });
    // Nothing is sent again until the operator decides.
    expect((await run(left, ok)).sent).toEqual([]);
  });
  test('a failing optional photo does not hold back the work', async () => {
    const work = [entry('photo'), entry('finish')];
    const { left } = await run(work, (e) =>
      e.command === 'photo' ? no(503) : ok,
    );
    expect(left.map((e) => e.command)).toEqual(['photo']);
    const needed = [entry('photo', 'a', { required: true }), entry('finish')];
    expect(
      (await run(needed, (e) => (e.command === 'photo' ? no(503) : ok))).left,
    ).toHaveLength(2);
  });
  test('another person’s entries on the same phone are never sent', async () => {
    const list = [entry('start', 'a', { user: 'someone' }), entry('start')];
    const { sent, left } = await run(list, ok);
    expect(sent).toEqual([list[1].id]);
    expect(left).toEqual([list[0]]);
  });
  test('waits longer after every failure, up to ten minutes', () => {
    expect([1, 2, 3].map(backoff)).toEqual([5000, 10000, 20000]);
    expect(backoff(40)).toBe(600000);
  });
});
describe('what the operator sees', () => {
  const job = {
    _id: 'a',
    status: 'Scheduled',
    equipment: { _id: 'm', engineHours: 100 },
  };
  const start = entry('start', 'a', { data: { startReading: 100 } });
  const finish = entry('finish', 'a', {
    data: { endReading: 104.5, areaAcres: 3 },
  });
  test('unsent work is shown and marked as unsent', () => {
    const [view, next] = overlay([job, { ...job, _id: 'b' }], [start, finish]);
    expect(view).toMatchObject({
      status: 'Awaiting confirmation',
      workingHours: 4.5,
      unsent: true,
    });
    // The next job on the same machine continues from the new reading.
    expect(next).toMatchObject({ unsent: false });
    expect(next.equipment.engineHours).toBe(104.5);
    expect(job.status).toBe('Scheduled');
  });
  test('an office change wins over a saved step that no longer fits', () =>
    expect(overlay([{ ...job, status: 'Cancelled' }], [start])[0].status).toBe(
      'Cancelled',
    ));
  test('a refused step is not displayed as done', () => {
    const [view] = overlay([job], [{ ...start, state: 'rejected' }, finish]);
    expect(view.status).toBe('Scheduled');
    expect(view.problem).toBeTruthy();
  });
  test('discarding a start also discards what was built on it', () => {
    expect(dependants(start, [start, finish])).toEqual([finish]);
    expect(dependants(finish, [start, finish])).toEqual([]);
  });
  test('only one job can run, and only within its booked time', () => {
    const now = new Date('2026-01-02T08:00:00Z');
    const due = {
      ...job,
      number: 'BK-1',
      startAt: '2026-01-02T07:00:00Z',
      endAt: '2026-01-02T12:00:00Z',
    };
    expect(startBlocker(due, [due], now)).toBe('');
    expect(startBlocker(due, [{ ...due, status: 'In Progress' }], now)).toMatch(
      'BK-1',
    );
    expect(
      startBlocker({ ...due, endAt: '2026-01-02T07:30:00Z' }, [], now),
    ).toMatch('passed');
    expect(group([due], now).due).toEqual([due]);
  });
  test('impossible readings are caught on the phone', () => {
    const working = { ...job, startReading: 100, unit: 'Acre' };
    expect(check('start', { startReading: '99' }, job).errors).toHaveProperty(
      'startReading',
    );
    expect(
      check('finish', { endReading: '99', areaAcres: '0' }, working).errors,
    ).toMatchObject({
      endReading: expect.any(String),
      areaAcres: expect.any(String),
    });
    expect(check('progress', {}, working).errors).not.toEqual({});
    expect(
      check('finish', { endReading: '103', areaAcres: '2.5' }, working),
    ).toEqual({ errors: {}, data: { endReading: 103, areaAcres: 2.5 } });
  });
});
test('the permission editor sends only differences from the role', async () => {
  useAuth.setState({
    user: { _id: 'o', role: 'Owner' },
    permissions: ['*'],
  });
  const put = jest.spyOn(api, 'put').mockResolvedValue({ data: {} });
  render(
    <Permissions
      user={{ _id: 'u1', name: 'Asha', role: 'Operator' }}
      onClose={() => {}}
      onSaved={() => {}}
    />,
  );
  // “Register farmers” needs “View farmers”, which is ticked along with it.
  fireEvent.click(screen.getByLabelText(/Register and edit farmers/));
  fireEvent.click(screen.getByLabelText(/Report breakdowns|breakdown/i));
  await act(async () => fireEvent.click(screen.getByText('Save permissions')));
  expect(put).toHaveBeenCalledWith('/users/u1/permissions', {
    grants: expect.arrayContaining(['farmers:read', 'farmers:write']),
    revokes: ['maintenance:report'],
  });
  expect(put.mock.calls[0][1].grants).toHaveLength(2);
});
