import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  AllowNotifications,
  NewJobBanner,
} from '../src/portals/operator/NewJob';
import {
  freshJobs,
  signalNewJob,
  usePermission,
} from '../src/portals/operator/jobAlerts';
import { useField } from '../src/portals/operator/store';
import { api } from '../src/services/api';

const job = (id, status = 'Scheduled', state = 'Assigned') => ({
  _id: id,
  status,
  duty: { state },
  startAt: '2026-12-30T03:30:00Z',
});
const notice = (id, rest) => ({
  _id: 'n' + id,
  title: 'New job assignment',
  message: `B-${id} · 30 Dec`,
  event: 'duty.assigned',
  path: '/jobs/' + id,
  ...rest,
});
const show = (notices, at = '/dashboard') =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <NewJobBanner notices={notices} />
    </MemoryRouter>,
  );
beforeEach(() => {
  act(() => useField.setState({ work: { jobs: [job('1'), job('2')] } }));
  jest.spyOn(api, 'patch').mockResolvedValue({ data: {} });
});
afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
  delete globalThis.Notification;
});

test('only unread, unanswered new jobs are announced', () => {
  const jobs = [
    job('1'),
    job('2', 'Cancelled'),
    job('3', 'Scheduled', 'Acknowledged'),
    job('4'),
    job('5'),
  ];
  const notices = [
    notice('1'),
    notice('2'),
    notice('3'),
    notice('4', { readAt: '2026-12-27' }),
    notice('5', { event: 'duty.updated' }),
    notice('gone'),
  ];
  expect(freshJobs(notices, jobs).map((n) => n._id)).toEqual(['n1']);
  expect(freshJobs(null, jobs)).toEqual([]);
});

test('the banner stays until each job is opened or put off', async () => {
  show([notice('1'), notice('2')]);
  expect(screen.getByText('B-1 · 30 Dec')).toBeTruthy();
  expect(screen.getByText('1 more after this one')).toBeTruthy();
  fireEvent.click(screen.getByText('Later'));
  expect(api.patch).toHaveBeenCalledWith('/notifications/n1/read');
  expect(screen.getByText('B-2 · 30 Dec')).toBeTruthy();
  fireEvent.click(screen.getByText('Open job'));
  await waitFor(() =>
    expect(api.patch).toHaveBeenCalledWith('/notifications/n2/read'),
  );
  expect(screen.queryByText('New job for you')).toBeNull();
});

test('the device notifies only in the background, and opens the job', async () => {
  const shown = [];
  globalThis.Notification = class {
    static permission = 'granted';
    constructor(title, options) {
      Object.assign(this, { title, ...options, close: jest.fn() });
      shown.push(this);
    }
  };
  jest.spyOn(window, 'focus').mockImplementation(() => {});
  const focus = jest.spyOn(document, 'hasFocus').mockReturnValue(true);
  const open = jest.fn();
  signalNewJob(notice('1'), open);
  await act(async () => {});
  expect(shown).toHaveLength(0);
  focus.mockReturnValue(false);
  signalNewJob(notice('1'), open);
  await waitFor(() => expect(shown).toHaveLength(1));
  expect(shown[0]).toMatchObject({ body: 'B-1 · 30 Dec', tag: 'n1' });
  shown[0].onclick();
  expect(open).toHaveBeenCalledWith('/jobs/1');
});

test('permission is asked for only after a tap', async () => {
  const requestPermission = jest.fn().mockResolvedValue('granted');
  globalThis.Notification = { permission: 'default', requestPermission };
  act(() => usePermission.setState({ state: 'default' }));
  render(<AllowNotifications explain />);
  expect(requestPermission).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Turn on new job notifications'));
  expect(await screen.findByText(/are on for this device/)).toBeTruthy();
});
