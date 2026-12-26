import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { jobActions } from '../src/modules/operations';
import { BillPage } from '../src/pages/BillPage';
import { Settings } from '../src/pages/Settings';
import { api } from '../src/services/api';
import { recall, remember, forget } from '../src/services/cache';
import { useAuth } from '../src/store/auth';
import { MemoryRouter } from 'react-router-dom';

const bill = {
  number: 'INV-1',
  status: 'Issued',
  issuedAt: '2026-05-10T04:00:00.000Z',
  farmer: 'Ramesh Patel',
  booking: 'BK-1',
  service: 'Rotavator work',
  quantity: 3,
  unit: 'Hour',
  ratePaise: 100000,
  totalPaise: 300000,
  paidPaise: 0,
  balancePaise: 300000,
  online: true,
  payments: [],
  business: { name: 'AgriDesk' },
};
const reply = (data) => ({ data: { data } });
beforeEach(() => {
  window.location.hash = '#token';
});
afterEach(() => {
  cleanup();
  forget();
  delete window.Razorpay;
  jest.restoreAllMocks();
});
function server({ paid }) {
  return jest.spyOn(api, 'post').mockImplementation(async (path) => {
    if (path.endsWith('/view')) return reply(bill);
    if (path.endsWith('/pay')) return reply({ key: 'k', order: 'o' });
    return paid();
  });
}
function checkout(report) {
  window.Razorpay = function (options) {
    this.open = () =>
      report ? options.handler(report) : options.modal.ondismiss();
  };
}
const report = {
  razorpay_order_id: 'o',
  razorpay_payment_id: 'p',
  razorpay_signature: 's',
};
test('a bill is shown as paid only after the server checked the payment', async () => {
  checkout(report);
  const post = server({
    paid: async () =>
      reply({
        ...bill,
        status: 'Paid',
        paidPaise: 300000,
        balancePaise: 0,
      }),
  });
  render(<BillPage />);
  expect(await screen.findByText('3 hours at ₹1,000')).toBeTruthy();
  fireEvent.click(screen.getByText('Pay online'));
  expect(await screen.findByText(/Payment received/)).toBeTruthy();
  expect(post).toHaveBeenLastCalledWith('/public/bills/paid', {
    token: 'token',
    order: 'o',
    payment: 'p',
    signature: 's',
  });
  expect(screen.queryByText('Pay online')).toBeNull();
});
test('nothing is reported when the payment window is closed', async () => {
  checkout(null);
  const post = server({ paid: jest.fn() });
  render(<BillPage />);
  fireEvent.click(await screen.findByText('Pay online'));
  await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
  expect(await screen.findByText('Pay online')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});
test('a payment the server could not check is never offered twice in words', async () => {
  checkout(report);
  server({ paid: () => Promise.reject(new Error('Network Error')) });
  render(<BillPage />);
  fireEvent.click(await screen.findByText('Pay online'));
  expect((await screen.findByRole('alert')).textContent).toMatch(
    /Do not pay again/,
  );
});
test('a profile sends only what was changed', async () => {
  useAuth.setState({
    user: {
      _id: 'u',
      name: 'Asha Patel',
      email: 'asha@example.test',
      role: 'Owner',
      permissions: ['*'],
      bio: 'Old words',
    },
  });
  const patch = jest.spyOn(api, 'patch').mockResolvedValue(
    reply({
      _id: 'u',
      name: 'Asha Patel',
      role: 'Owner',
      phone: '9876543210',
    }),
  );
  render(
    <MemoryRouter>
      <Settings />
    </MemoryRouter>,
  );
  expect(screen.getByText('Save profile').disabled).toBe(true);
  fireEvent.change(screen.getByLabelText(/^Phone/), {
    target: { value: '12' },
  });
  fireEvent.click(screen.getByText('Save profile'));
  expect(await screen.findByText('Enter a valid phone number.')).toBeTruthy();
  expect(patch).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText(/^Phone/), {
    target: { value: '9876543210' },
  });
  fireEvent.change(screen.getByLabelText(/^Bio/), { target: { value: '' } });
  fireEvent.click(screen.getByText('Save profile'));
  await waitFor(() =>
    expect(patch).toHaveBeenCalledWith('/users/me', {
      phone: '9876543210',
      bio: null,
    }),
  );
  await waitFor(() => expect(useAuth.getState().user.phone).toBe('9876543210'));
});
test('area is asked only for work agreed per acre', () => {
  const keys = (rateUnit) =>
    jobActions({ _id: 'j', status: 'In Progress' }, { rateUnit })[0].fields.map(
      (f) => f[0],
    );
  expect(keys('Hour')).not.toContain('areaAcres');
  expect(keys('Acre')).toContain('areaAcres');
});
test('remembered answers are dropped when someone signs out', () => {
  remember('a', 1);
  expect(recall('a')).toBe(1);
  useAuth.getState().clear();
  expect(recall('a')).toBeUndefined();
});
