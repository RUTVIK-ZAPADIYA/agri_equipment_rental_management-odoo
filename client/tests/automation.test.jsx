import { afterEach, describe, expect, jest, test } from '@jest/globals';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { effective } from '../../server/src/config/permissions.js';
import { ResourceForm } from '../src/components/ResourceForm';
import { automationTabs } from '../src/modules/automation';
import { bookingActions } from '../src/modules/bookings';
import { modules } from '../src/modules/config';
import { sendRequest } from '../src/modules/landing/enquiry-draft';
import { kindOf } from '../src/modules/notices';
import { navigationFor } from '../src/navigation/nav';
import { AutomationSettings } from '../src/pages/AutomationSettings';
import {
  daysOf,
  group,
  monthGrid,
  stateOf,
} from '../src/portals/operator/jobView';
import { applyEntry, flush, overlay } from '../src/portals/operator/outbox';
import { api } from '../src/services/api';
import { forget } from '../src/services/cache';
afterEach(() => {
  cleanup();
  forget();
  jest.restoreAllMocks();
});
const canAs = (role) => {
  const list = effective({ role });
  return (p) => list.includes('*') || list.includes(p);
};
const links = (role) =>
  navigationFor(role, canAs(role)).flatMap((g) => g.items.map((i) => i.to));
describe('who sees automation', () => {
  test('only the Owner is offered the rules', () => {
    expect(canAs('Owner')('automation:manage')).toBe(true);
    for (const role of ['Manager', 'Staff', 'Mechanic'])
      expect(canAs(role)('automation:manage')).toBe(false);
  });
  test('every page is offered once', () => {
    for (const role of ['Owner', 'Manager', 'Staff', 'Mechanic']) {
      const pages = links(role).map((to) => to.split('?')[0]);
      expect(new Set(pages).size).toBe(pages.length);
    }
  });
  test('it works in the background: no menu leads to it', () => {
    for (const role of ['Owner', 'Manager', 'Staff', 'Mechanic'])
      expect(links(role).filter((to) => to.includes('automation'))).toEqual([]);
    const staff = canAs('Staff');
    expect(
      Object.values(automationTabs).filter((t) => staff(t.permission)),
    ).toEqual([]);
  });
  test('retry is offered only for failed work and only with permission', () => {
    const { rowActions } = automationTabs.deliveries;
    const row = { _id: 'd', subject: 'S', recipient: {}, status: 'Failed' };
    expect(rowActions(row, () => true)).toHaveLength(1);
    expect(rowActions(row, () => false)).toEqual([]);
    expect(rowActions({ ...row, status: 'Sent' }, () => true)).toEqual([]);
  });
  test('messages are filed by their event, not by their wording', () => {
    expect(kindOf({ event: 'duty.assigned', title: 'Payment' }).id).toBe(
      'jobs',
    );
    expect(kindOf({ title: 'Something else' }).id).toBeDefined();
  });
});
test('a waiting booking can jump the queue only with a reason', () => {
  const booking = {
    _id: 'b',
    number: 'BK-1',
    status: 'Pending',
    queue: { state: 'Waiting' },
  };
  const named = (b, label, can = () => true) =>
    bookingActions(b, can).find((a) => a.label === label);
  const jump = named(booking, 'Serve before others');
  expect(jump.action.fields.map((f) => f[0])).toEqual(['reason']);
  expect(named(booking, 'Find a free machine')).toBeUndefined();
  expect(
    named({ ...booking, queue: { state: 'Manual' } }, 'Find a free machine'),
  ).toBeDefined();
  expect(
    named(booking, 'Serve before others', (p) => p !== 'dispatch:write'),
  ).toBeUndefined();
});

const job = (extra = {}) => ({
  _id: 'a',
  number: 'BK-1',
  status: 'Scheduled',
  startAt: '2026-05-10T04:00:00.000Z',
  endAt: '2026-05-10T08:00:00.000Z',
  duty: { number: 'DT-1', state: 'Assigned' },
  ...extra,
});
const entry = (seq, command, extra = {}) => ({
  seq,
  id: 'id-' + seq,
  user: 'me',
  job: 'a',
  command,
  occurredAt: '2026-05-10T03:00:00.000Z',
  state: 'waiting',
  attempts: 0,
  nextAt: 0,
  ...extra,
});
describe('duty answers on the phone', () => {
  test('show at once and never go backwards', () => {
    const [seen] = overlay([job()], [entry(1, 'acknowledge')]);
    expect(seen.duty).toMatchObject({ state: 'Acknowledged' });
    expect(seen.unsent).toBe(true);
    const moving = applyEntry(job(), entry(1, 'enRoute'));
    expect(stateOf(moving)).toBe('En Route');
    expect(applyEntry(moving, entry(2, 'acknowledge'))).toBe(moving);
    const cancelled = job({ status: 'Cancelled' });
    expect(applyEntry(cancelled, entry(1, 'acknowledge'))).toBe(cancelled);
  });
  test('a refused answer disappears and does not hold up the work', async () => {
    const rows = new Map(
      [
        entry(1, 'acknowledge'),
        entry(2, 'enRoute', { nextAt: Infinity }),
        entry(3, 'start', { data: { startReading: 1 } }),
      ].map((e) => [e.seq, e]),
    );
    const sent = [];
    await flush({
      user: 'me',
      store: {
        list: async () => [...rows.values()],
        put: async (e) => void rows.set(e.seq, e),
        remove: async (s) => void rows.delete(s),
      },
      send: async (e) => {
        sent.push(e.command);
        return e.command === 'acknowledge'
          ? { status: 409, body: { success: false, error: {} } }
          : { status: 200, body: { success: true, data: {} } };
      },
    });
    expect(sent).toEqual(['acknowledge', 'start']);
    expect([...rows.values()].map((e) => e.command)).toEqual(['enRoute']);
  });
  test('reassigned and cancelled duties are told apart from finished work', () => {
    const jobs = [
      job({ status: 'Cancelled', duty: { state: 'Reassigned' } }),
      job({ status: 'Cancelled', duty: { state: 'Cancelled' } }),
      job({ status: 'Completed', duty: { state: 'Completed' } }),
    ];
    expect(jobs.map(stateOf)).toEqual(['Reassigned', 'Cancelled', 'Completed']);
    expect(group(jobs).done).toHaveLength(1);
    expect(group(jobs).stopped).toHaveLength(2);
  });
});
test('the calendar shows overnight work on both days and whole weeks', () => {
  const night = job({
    startAt: new Date(2026, 4, 10, 22).toISOString(),
    endAt: new Date(2026, 4, 11, 2).toISOString(),
  });
  const days = daysOf([night, job({ status: 'Cancelled' })]);
  expect([...days.keys()]).toEqual([
    new Date(2026, 4, 10).toDateString(),
    new Date(2026, 4, 11).toDateString(),
  ]);
  for (let month = 0; month < 12; month += 1) {
    const grid = monthGrid(new Date(2026, month, 15));
    expect(grid.length % 7).toBe(0);
    expect(grid[0].getDay()).toBe(1);
    expect(grid.filter((d) => d.getMonth() === month)).toHaveLength(
      new Date(2026, month + 1, 0).getDate(),
    );
  }
});

const defaults = {
  enabled: true,
  confirmation: { auto: true },
  reminders: { payments: true, paymentDays: [0, 3, 7] },
  muted: { email: [], inApp: [] },
  templates: {},
  queue: { strict: true, maxAttempts: 5 },
  allocation: { machineRule: 'leastUsed', baseLatitude: null },
  duties: {},
  rescheduling: {},
  billing: {},
  email: {},
  contact: {},
  reports: { daily: {}, weekly: {}, monthly: {} },
};
test('the rules page saves what changed together with its version', async () => {
  jest.spyOn(api, 'get').mockResolvedValue({
    data: {
      data: {
        values: defaults,
        version: 4,
        available: true,
        messages: [
          {
            event: 'booking.confirmed',
            label: 'Booking confirmed',
            audience: 'Farmer',
            farmer: true,
            English: { subject: 'Confirmed', body: 'Body' },
            Hindi: { subject: 'पुष्टि', body: 'पाठ' },
          },
        ],
      },
    },
  });
  const put = jest.spyOn(api, 'put').mockResolvedValue({});
  render(
    <MemoryRouter>
      <AutomationSettings />
    </MemoryRouter>,
  );
  const save = await screen.findByText('Save rules');
  expect(save.disabled).toBe(true);
  fireEvent.click(screen.getByLabelText(/Confirm bookings automatically/));
  fireEvent.change(screen.getByLabelText(/Remind after the due date/), {
    target: { value: '7, 1,, 7' },
  });
  fireEvent.click(screen.getByLabelText('Booking confirmed: email'));
  fireEvent.change(screen.getByLabelText(/^Subject/), {
    target: { value: 'All set' },
  });
  // Only the fields this test needs are filled in, so browser checks are skipped.
  fireEvent.submit(save.closest('form'));
  await waitFor(() => expect(put).toHaveBeenCalled());
  const [path, body] = put.mock.calls[0];
  expect(path).toBe('/automation/settings');
  expect(body.version).toBe(4);
  expect(body.values).toEqual({
    ...defaults,
    confirmation: { auto: !defaults.confirmation.auto },
    reminders: { ...defaults.reminders, paymentDays: [1, 7] },
    muted: { ...defaults.muted, email: ['booking.confirmed'] },
    templates: {
      'booking.confirmed': { English: { subject: 'All set', body: 'Body' } },
    },
  });
});
test('a service form leaves the pairing of equipment to the server', async () => {
  const items = [
    { _id: '1'.repeat(24), name: 'Tractor' },
    { _id: '2'.repeat(24), name: 'Rotavator' },
  ];
  jest.spyOn(api, 'get').mockResolvedValue({
    data: { data: { items, pagination: { total: 2, page: 1, pages: 1 } } },
  });
  const patch = jest.spyOn(api, 'patch').mockResolvedValue({});
  render(
    <ResourceForm
      resource="rental-services"
      config={modules['rental-services']}
      record={{
        _id: 's',
        name: 'Rotavator work',
        unit: 'Hour',
        currentRatePaise: 10000,
        categories: items,
      }}
      onClose={() => {}}
    />,
  );
  fireEvent.click(screen.getByText('Save changes'));
  await waitFor(() => expect(patch).toHaveBeenCalled());
  const sent = patch.mock.calls[0][1];
  expect(sent).toMatchObject({
    categories: items.map((c) => c._id),
    currentRatePaise: 10000,
  });
  // What an earlier decision or the server chose is not overwritten.
  expect(sent).not.toHaveProperty('implementCategories');
  // Every service is charged by the hour, so there is no unit to send.
  expect(sent).not.toHaveProperty('unit');
});
test('the website says “received” only when the server accepted the request', async () => {
  const post = jest.spyOn(api, 'post').mockResolvedValueOnce({});
  expect((await sendRequest({ name: 'A', notes: '' })).sent).toBe(true);
  expect(post.mock.calls[0]).toEqual(['/public/requests', { name: 'A' }]);
  post.mockRejectedValueOnce(new Error('Network Error'));
  const failed = await sendRequest({ name: 'A' });
  expect(failed.sent).toBe(false);
  expect(failed.text).toMatch(/^Not sent/);
});
