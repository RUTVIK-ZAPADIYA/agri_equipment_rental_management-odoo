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
  keepPushConnected,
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

test('a device is registered one attempt at a time, again after a failure', async () => {
  jest.useFakeTimers();
  const endpoint = 'https://fcm.googleapis.com/fcm/send/x';
  const key = Uint8Array.from([1, 2, 3]);
  let device = null;
  const pushManager = {
    getSubscription: jest.fn(async () => device),
    subscribe: jest
      .fn()
      .mockRejectedValueOnce(new Error('push service error'))
      .mockImplementation(async () => {
        await Promise.resolve();
        device = {
          options: { applicationServerKey: key.buffer },
          toJSON: () => ({ endpoint, keys: {} }),
        };
        return device;
      }),
  };
  globalThis.PushManager = class {};
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { ready: Promise.resolve({ pushManager }) },
  });
  jest
    .spyOn(api, 'get')
    .mockResolvedValue({ data: { data: { publicKey: 'AQID' } } });
  const post = jest.spyOn(api, 'post').mockResolvedValue({ data: {} });
  const stop = keepPushConnected();
  try {
    await jest.advanceTimersByTimeAsync(1000);
    expect(usePermission.getState()).toMatchObject({
      push: false,
      connecting: false,
    });
    await jest.advanceTimersByTimeAsync(60000);
    expect(usePermission.getState().push).toBe(true);
    expect(post).toHaveBeenCalledWith('/push/devices', { endpoint, keys: {} });
    device = null;
    // React may start this twice at once, for example after a sign-in.
    keepPushConnected()();
    keepPushConnected()();
    await jest.advanceTimersByTimeAsync(1000);
    expect(pushManager.subscribe).toHaveBeenCalledTimes(3);
  } finally {
    stop();
    jest.useRealTimers();
    delete navigator.serviceWorker;
    delete globalThis.PushManager;
  }
});
