import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { DataTable } from '../src/components/table/DataTable';
import { col } from '../src/components/table/columns';
import { TooltipProvider } from '../src/components/ui/menu';
import { FormFields } from '../src/components/form/FormFields';
import { BookingForm, suggestEnd } from '../src/components/BookingForm';
import { validate } from '../src/components/form/rules';
import {
  allowedGroups,
  currentItem,
  navigationFor,
  pagesOf,
} from '../src/navigation/nav';
import { groupExpenses } from '../src/modules/reports';
import { usePreferences } from '../src/store/preferences';
import { useAuth } from '../src/store/auth';
import { api } from '../src/services/api';
import { forget } from '../src/services/cache';
import {
  fillPeriods,
  previousRange,
  seasonRange,
  yearRange,
} from '../src/utils/period';
import { can } from '../../server/src/config/permissions.js';

const people = [
  { _id: '1', name: 'Bina', status: 'Active', owedPaise: 900 },
  { _id: '2', name: 'Arun', status: 'Inactive', owedPaise: 10000 },
  { _id: '3', name: 'Chetan', status: 'Active', owedPaise: null },
];
const columns = [
  col('name', 'Name'),
  col('status', 'Status'),
  col('owedPaise', 'Owed', 'money'),
];
const filters = [
  {
    key: 'status',
    label: 'Status',
    quick: true,
    options: ['Active', 'Inactive'],
    value: (r) => r.status,
  },
];
const names = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell')[0].textContent);
function table(props) {
  return render(
    <TooltipProvider>
      <DataTable
        id="test"
        endpoint="/people"
        columns={columns}
        filters={filters}
        empty={{ title: 'Nobody yet' }}
        {...props}
      />
    </TooltipProvider>,
  );
}
beforeEach(() => {
  forget();
  localStorage.clear();
  act(() => usePreferences.setState({ tables: {} }));
});
afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});
const respond = (items) =>
  jest.spyOn(api, 'get').mockResolvedValue({
    data: { data: { items, pagination: { total: items.length } } },
  });

test('the table sorts money by value and keeps blanks last both ways', async () => {
  respond(people);
  table();
  await screen.findByText('Bina');
  const owed = screen.getByRole('button', { name: 'Owed' });
  fireEvent.click(owed);
  await waitFor(() => expect(names()).toEqual(['Bina', 'Arun', 'Chetan']));
  fireEvent.click(owed);
  await waitFor(() => expect(names()).toEqual(['Arun', 'Bina', 'Chetan']));
});

test('filters narrow the table, show a chip and can be cleared', async () => {
  respond(people);
  table();
  await screen.findByText('Bina');
  fireEvent.change(screen.getByLabelText('Status'), {
    target: { value: 'Inactive' },
  });
  await waitFor(() => expect(names()).toEqual(['Arun']));
  fireEvent.click(screen.getByText('Clear all'));
  await waitFor(() => expect(names()).toHaveLength(3));
});

test('bulk actions run only on eligible rows after confirmation', async () => {
  respond(people);
  const run = jest.fn().mockResolvedValue({});
  table({
    bulkActions: [
      {
        label: 'Deactivate',
        icon: () => null,
        eligible: (r) => r.status === 'Active',
        confirm: (n) => `${n} will change.`,
        run,
      },
    ],
  });
  fireEvent.click(await screen.findByLabelText('Select this page'));
  fireEvent.click(screen.getByRole('button', { name: /Deactivate \(2\)/ }));
  expect(run).not.toHaveBeenCalled();
  expect(screen.getByText('2 will change.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Deactivate' }));
  await waitFor(() => expect(run).toHaveBeenCalledTimes(2));
  expect(run.mock.calls.map(([r]) => r.name)).toEqual(['Bina', 'Chetan']);
});

test('rows open with a click and are ticked only when that is useful', async () => {
  respond(people);
  const onOpen = jest.fn();
  table({ onOpen });
  fireEvent.click(await screen.findByText('Bina'));
  fireEvent.click(screen.getAllByText('Active', { selector: 'td' })[0]);
  expect(onOpen.mock.calls.map(([r]) => r.name)).toEqual(['Bina', 'Bina']);
  expect(screen.queryByLabelText('Select this page')).toBeNull();
});

test('a failed load offers a retry instead of an empty table', async () => {
  const get = jest.spyOn(api, 'get').mockRejectedValue(new Error('offline'));
  table();
  const retry = await screen.findByRole('button', { name: /try again|retry/i });
  get.mockResolvedValue({
    data: { data: { items: people, pagination: { total: 3 } } },
  });
  fireEvent.click(retry);
  expect(await screen.findByText('Bina')).toBeTruthy();
});

test('an incomplete booking is explained and never sent', async () => {
  act(() => useAuth.setState({ permissions: ['*'] }));
  const post = jest.spyOn(api, 'post');
  const service = {
    _id: 's',
    name: 'Seed Drill',
    unit: 'Hour',
    currentRatePaise: 90000,
  };
  render(<BookingForm service={service} onClose={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Create booking' }));
  expect(await screen.findByText('Farmer is required.')).toBeTruthy();
  expect(screen.getByText('Start is required.')).toBeTruthy();
  expect(post).not.toHaveBeenCalled();
});

test('the end of a booking follows from its quantity', () => {
  const from = { startAt: '2027-01-05T08:00' };
  const end = (quantity) => suggestEnd({}, { ...from, quantity });
  expect(end('2.5')).toBe('2027-01-05T10:30');
  expect(end(72)).toBe('2027-01-08T08:00');
  expect(end('')).toBe('');
  expect(suggestEnd({}, { startAt: '', quantity: 2 })).toBe('');
});

test('rarely needed fields stay behind one line unless they are filled', () => {
  const fields = [
    { key: 'name', label: 'Name' },
    { key: 'notes', label: 'Notes', more: true },
  ];
  const show = (values, errors) =>
    render(
      <FormFields fields={fields} values={values} errors={errors} />,
    ).container.querySelector('details').open;
  expect(show({ name: 'A' })).toBe(false);
  expect(show({ notes: 'Kept' })).toBe(true);
  expect(show({}, { notes: 'Too long' })).toBe(true);
});

test('form rules check hidden, conditional and typed fields', () => {
  const fields = [
    { key: 'method', label: 'Method' },
    {
      key: 'reference',
      label: 'Reference',
      required: true,
      when: (v) => v.method === 'UPI',
    },
    { key: 'amount', label: 'Amount (₹)', type: 'money', required: true },
  ];
  expect(validate(fields, { method: 'Cash', amount: '5' })).toEqual({});
  expect(validate(fields, { method: 'UPI', amount: '-1' })).toEqual({
    reference: 'Reference is required.',
    amount: 'Enter 0 or more.',
  });
});

test('periods follow the Indian financial year and seasons', () => {
  expect(yearRange(2025, 4, '2026-12-26')).toEqual({
    from: '2025-04-01',
    to: '2026-03-31',
  });
  expect(seasonRange('2026-02-10')).toMatchObject({
    name: 'Rabi',
    from: '2025-11-01',
  });
  expect(previousRange({ from: '2026-03-01', to: '2026-03-10' })).toEqual({
    from: '2026-02-19',
    to: '2026-02-28',
  });
  const range = { from: '2026-01-30', to: '2026-03-02' };
  const paid = [{ period: '2026-03', paid: 7 }];
  expect(fillPeriods(paid, 'month', range, { paid: 0 })).toEqual([
    { period: '2026-01', paid: 0 },
    { period: '2026-02', paid: 0 },
    { period: '2026-03', paid: 7 },
  ]);
});

test('expenses are grouped by category within India-time days', () => {
  const entry = (date, category, amountPaise) => ({
    date,
    category,
    amountPaise,
  });
  const rows = groupExpenses(
    [
      entry('2026-05-01T10:00:00Z', 'Tractor EMI', 500),
      entry('2026-04-30T19:00:00Z', 'Tractor EMI', 200),
      entry('2026-05-31T19:00:00Z', 'Other', 900),
    ],
    { from: '2026-05-01', to: '2026-05-31' },
  );
  expect(rows).toEqual([
    { category: 'Tractor EMI', entries: 2, amountPaise: 700 },
  ]);
});

test('navigation matches module views and respects each role', () => {
  const at = (pathname, search = '') => currentItem({ pathname, search })?.to;
  expect(at('/billing', '?tab=payments')).toBe('/billing');
  expect(at('/billing', '?status=open')).toBe('/billing');
  expect(at('/farmers/abc')).toBe('/farmers');
  const links = (role) =>
    allowedGroups((p) => can(role, p)).flatMap((g) => g.items.map((i) => i.to));
  expect(at('/villages/abc')).toBe('/farmers');
  // Every page appears once, whatever a person may open.
  for (const role of ['Owner', 'Manager', 'Staff', 'Mechanic']) {
    const allowed = role === 'Owner' ? () => true : (p) => can(role, p);
    const pages = navigationFor(role, allowed)
      .flatMap((g) => g.items.flatMap(pagesOf))
      .map((i) => i.to.split('?')[0]);
    expect(new Set(pages).size).toBe(pages.length);
  }
  const only = (permission) =>
    navigationFor('Staff', (p) => p === permission)
      .flatMap((g) => g.items)
      .filter((i) => i.permission === permission);
  expect(only('villages:read')).toMatchObject([
    { to: '/villages', label: 'Villages' },
  ]);
  expect(links('Mechanic')).not.toContain('/accounts');
  expect(links('Mechanic')).toContain('/maintenance');
  expect(links('Staff')).not.toContain('/reports');
  expect(links('Owner')).toContain('/users');
});
