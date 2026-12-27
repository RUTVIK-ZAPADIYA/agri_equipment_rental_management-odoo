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
import { MemoryRouter, useLocation } from 'react-router-dom';
import { TooltipProvider } from '../src/components/ui/menu';
import { ResourcePage } from '../src/pages/ResourcePage';
import { servicePhoto } from '../src/components/ServiceCard';
import { usePreferences } from '../src/store/preferences';
import { useAuth } from '../src/store/auth';
import { api } from '../src/services/api';
import { forget } from '../src/services/cache';

const service = (id, name, categories, rest) => ({
  _id: id,
  name,
  categories: categories.map((c) => ({ _id: c, name: c })),
  unit: 'Hour',
  rateVersion: 1,
  active: true,
  withOperator: true,
  updatedAt: '2026-12-01T00:00:00Z',
  ...rest,
});
const services = [
  service('1', 'Seed Drill', ['Seed Drill'], {
    currentRatePaise: 90000,
    description: 'Sows even rows.',
  }),
  service('2', 'Canal watering', ['Water Pump'], {
    currentRatePaise: 5000,
    withOperator: false,
    active: false,
  }),
];
beforeEach(() => {
  forget();
  localStorage.clear();
  act(() => {
    usePreferences.setState({ tables: {} });
    useAuth.setState({ user: { _id: 'me', role: 'Owner' }, can: () => true });
  });
  jest.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: {
      data: url.includes('history')
        ? { rates: [] }
        : { items: services, pagination: { total: services.length } },
    },
  }));
});
afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});
const Address = () => <output>{useLocation().pathname}</output>;
const show = () =>
  render(
    <MemoryRouter>
      <TooltipProvider>
        <ResourcePage resource="rental-services" />
        <Address />
      </TooltipProvider>
    </MemoryRouter>,
  );
const titles = () =>
  screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);

test('a photo follows the service name, then its equipment', () => {
  expect(services.map(servicePhoto)).toEqual([
    '/agri/seed-drill.webp',
    '/agri/pump.webp',
  ]);
  expect(servicePhoto({ name: 'Custom', categories: [] })).toBeNull();
});

test('each service shows its photo and details, and opens from the photo', async () => {
  show();
  const image = await screen.findByAltText('Seed Drill');
  const card = within(image.closest('li'));
  for (const text of ['₹900', 'Sows even rows.', 'Included', 'Active'])
    expect(card.getByText(text, { exact: false })).toBeTruthy();
  const other = within(screen.getByAltText('Canal watering').closest('li'));
  expect(other.getByText('Not included')).toBeTruthy();
  expect(other.getByText('Inactive')).toBeTruthy();
  fireEvent.click(image);
  expect(screen.getByText('/rental-services/1')).toBeTruthy();
});

test('cards keep selection and sorting', async () => {
  show();
  fireEvent.click(await screen.findByLabelText('Select this page'));
  expect(screen.getByText('2 selected')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Sort by'), {
    target: { value: 'currentRatePaise:asc' },
  });
  await waitFor(() =>
    expect(titles()).toEqual(['Canal watering', 'Seed Drill']),
  );
});

test('the menu of a card offers its next steps, and booking only while active', async () => {
  show();
  const open = async (name) => {
    fireEvent.keyDown(await screen.findByLabelText(`Actions for ${name}`), {
      key: 'Enter',
    });
    const items = (await screen.findAllByRole('menuitem')).map(
      (i) => i.textContent,
    );
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    return items;
  };
  expect(await open('Seed Drill')).toEqual([
    'Create booking',
    'Edit',
    'Deactivate',
  ]);
  expect(await open('Canal watering')).toEqual(['Edit', 'Deactivate']);
});
