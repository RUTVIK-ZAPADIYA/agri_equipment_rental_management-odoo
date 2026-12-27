import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import App from '../src/App';
import { ResourceForm } from '../src/components/ResourceForm';
import { modules } from '../src/modules/config';
import { useAuth } from '../src/store/auth';
import { PortalAccess } from '../src/components/PortalAccess';
import { useLanguage } from '../src/portals/farmer/text';
import { api } from '../src/services/api';
import { forget } from '../src/services/cache';

const reply = (data) => ({ data: { data } });
const token = 'a'.repeat(43);
const me = {
  name: 'Ramesh Patel',
  phone: '5000000001',
  language: 'English',
  fields: [{ _id: 'f1', identifier: 'North', areaAcres: 3 }],
  business: { name: 'AgriDesk', phone: '+91 98765 43210' },
};
const booking = {
  _id: 'b1',
  number: 'BK-1',
  status: 'In Progress',
  service: 'Seed Drill',
  startAt: '2026-12-26T04:00:00Z',
  endAt: '2026-12-26T06:00:00Z',
  quantity: 2,
  unit: 'Hour',
  ratePaise: 90000,
  estimatePaise: 180000,
  machines: ['Drill A'],
  canCancel: false,
  work: {
    status: 'Awaiting confirmation',
    measurement: 'm1',
    quantity: 2.5,
    unit: 'Hour',
    startReading: 10,
    endReading: 12.5,
  },
};
let answers;
let post;
beforeEach(() => {
  forget();
  localStorage.clear();
  act(() => useLanguage.setState({ language: 'English' }));
  answers = {
    '/farmer/me': me,
    '/farmer/home': {
      duePaise: 250000,
      openBills: 1,
      nextBill: { dueAt: null },
      toConfirm: [booking],
      coming: [],
    },
    '/farmer/bookings/b1': booking,
    '/farmer/services': [
      {
        _id: 's1',
        name: 'Seed Drill',
        ratePaise: 90000,
        categories: [],
        operator: true,
      },
    ],
    '/farmer/bills': [
      {
        _id: 'i1',
        number: 'INV-1',
        status: 'Issued',
        balancePaise: 250000,
        totalPaise: 250000,
        path: '/bill#x',
      },
    ],
  };
  jest.spyOn(api, 'get').mockImplementation(async (url) => {
    if (answers[url]) return reply(answers[url]);
    throw { response: { status: 401 } };
  });
  post = jest.spyOn(api, 'post').mockResolvedValue(reply({}));
  jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
  jest.restoreAllMocks();
});
const open = (path) => {
  window.history.replaceState(null, '', path);
  return render(<App />);
};
const button = (name) => screen.findByRole('button', { name });

test('a farmer signs in with a code and never meets the team sign-in', async () => {
  delete answers['/farmer/me'];
  open('/farmer');
  fireEvent.change(await screen.findByLabelText(/Mobile number/), {
    target: { value: '5000000001' },
  });
  post.mockResolvedValue(
    reply({ challengeId: token, minutes: 5, resendSeconds: 60 }),
  );
  fireEvent.click(await button('Send me a code'));
  fireEvent.change(await screen.findByLabelText('6-digit code'), {
    target: { value: '12 34 56' },
  });
  expect((await button(/New code in/)).disabled).toBe(true);
  answers['/farmer/me'] = me;
  fireEvent.click(await button('Sign in'));
  await screen.findByText('Hello, Ramesh Patel');
  expect(post).toHaveBeenLastCalledWith('/farmer/auth/verify', {
    challengeId: token,
    code: '123456',
  });
  expect(api.get).not.toHaveBeenCalledWith('/auth/me');
});
test('a link opens its own account, even over a signed-in one', async () => {
  open('/farmer#' + token);
  await button('Open my account');
  // Opening the page alone does not use up the link.
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(await button('Open my account'));
  await screen.findByText('Hello, Ramesh Patel');
  expect(post).toHaveBeenCalledWith('/farmer/auth/link', { token });
  expect(window.location.hash).toBe('');
});
test('finished work is checked and confirmed from the home page', async () => {
  open('/farmer');
  fireEvent.click(await screen.findByText('Check and confirm'));
  await screen.findByText('2.5 hours');
  fireEvent.click(await button('Yes, this is correct'));
  await screen.findByText('Thank you. The work is confirmed.');
  expect(post).toHaveBeenCalledWith('/farmer/bookings/b1/confirm-work', {
    measurement: 'm1',
    accepted: true,
  });
});
test('a problem goes to the office and confirms nothing', async () => {
  open('/farmer/bookings/b1');
  fireEvent.click(await button('No, there is a problem'));
  fireEvent.change(screen.getByLabelText('What is wrong?'), {
    target: { value: 'Only two hours' },
  });
  fireEvent.click(await button('Send'));
  await screen.findByText('The office has your message and will call you.');
  expect(post.mock.calls).toEqual([
    ['/farmer/messages', { text: 'Only two hours', booking: 'b1' }],
  ]);
});
test('a request sends the Indian time and shows what it may cost', async () => {
  open('/farmer/request');
  fireEvent.click(await button(/Seed Drill/));
  fireEvent.click(await button('More hours'));
  screen.getByText('₹2,250');
  const day = screen.getByLabelText('Date').value;
  post.mockResolvedValue(
    reply({ _id: 'b9', service: 'Seed Drill', startAt: booking.startAt }),
  );
  fireEvent.click(await button('Send request'));
  await screen.findByText('Request received');
  expect(post).toHaveBeenCalledWith('/farmer/bookings', {
    service: 's1',
    field: 'f1',
    startAt: new Date(day + 'T08:00:00+05:30').toISOString(),
    quantity: 2.5,
  });
});
test('the portal and the answers of the server appear in Hindi', async () => {
  answers['/farmer/me'] = { ...me, language: 'Hindi' };
  open('/farmer/bookings/b1');
  await screen.findByText('क्या यह सही है?');
  post.mockRejectedValue({
    response: {
      status: 409,
      data: { error: { message: 'This work is already confirmed.' } },
    },
  });
  fireEvent.click(await button('हां, यह सही है'));
  await screen.findByText('इस काम की पुष्टि हो चुकी है।');
});
test('an ended session returns to the sign-in page', async () => {
  open('/farmer/bills');
  await screen.findByText('Not paid');
  act(() => window.dispatchEvent(new Event('session-expired')));
  await screen.findByText('Farmer sign-in');
  expect(screen.queryByText('Not paid')).toBeNull();
});
test('a Farmer account asks for the farmer instead of an employee record', async () => {
  answers['/farmers'] = {
    items: [{ _id: 'f1', name: 'Ramesh Patel', phone: '5000000001' }],
  };
  render(
    <ResourceForm resource="users" config={modules.users} onClose={() => {}} />,
  );
  const fill = (label, value) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  screen.getByLabelText(/Employee record/);
  fill(/Full name/, 'Ramesh Patel');
  fill(/Email address/, 'ramesh@example.com');
  fill(/^Password/, 'Farmer-account-2026');
  fill(/^Role/, 'Farmer');
  expect(screen.queryByLabelText(/Employee record/)).toBeNull();
  fireEvent.click(await button('Add team member'));
  await screen.findByText('Farmer record is required.');
  fireEvent.focus(screen.getByRole('combobox', { name: 'Farmer record' }));
  fireEvent.mouseDown(await screen.findByRole('option', { name: /Ramesh/ }));
  fireEvent.click(await button('Add team member'));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/users',
      expect.objectContaining({ role: 'Farmer', farmer: 'f1' }),
    ),
  );
  expect(post.mock.calls[0][1]).not.toHaveProperty('employee');
});
test('a Farmer account is sent on and never stored as a team member', async () => {
  useAuth.setState({ user: null, pendingChallenge: { challengeId: token } });
  post.mockResolvedValue(reply({ portal: '/farmer' }));
  // jsdom reports that it cannot leave the page.
  const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
  await useAuth.getState().verifyOtp('123456');
  quiet.mockRestore();
  expect(useAuth.getState().user).toBeNull();
});
test('the office creates a link and can end the access', async () => {
  const path = '/farmers/f1/portal-access';
  answers[path] = {
    lastLoginAt: '2026-12-20T04:00:00Z',
    linkUntil: null,
    emailCodes: false,
  };
  post.mockResolvedValue(reply({ token }));
  const remove = jest.spyOn(api, 'delete').mockResolvedValue(reply({}));
  render(
    <PortalAccess
      farmer={{ _id: 'f1', name: 'Ramesh', phone: '+91 50000 00001' }}
      onClose={() => {}}
    />,
  );
  await screen.findByText('No usable email address');
  fireEvent.click(await button('Create sign-in link'));
  const link = await screen.findByLabelText('Farmer sign-in link');
  expect(link.value).toBe(window.location.origin + '/farmer#' + token);
  expect(
    screen.getByRole('link', { name: /WhatsApp/ }).getAttribute('href'),
  ).toContain('https://wa.me/915000000001?text=');
  fireEvent.click(await button('Sign out everywhere'));
  await waitFor(() => expect(remove).toHaveBeenCalledWith(path));
});
