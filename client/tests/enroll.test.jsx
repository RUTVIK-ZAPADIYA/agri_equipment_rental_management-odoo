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
import { Enroll, newPassword } from '../src/pages/Enroll';
import { Login } from '../src/pages/Login';
import { useAuth } from '../src/store/auth';
import { api } from '../src/services/api';
import { forget } from '../src/services/cache';
import { isStrongPassword } from '../../shared/password-policy';

const village = 'a'.repeat(24);
const reply = (data) => ({ data: { data } });
let post;
beforeEach(() => {
  forget();
  act(() =>
    useAuth.setState({
      user: { _id: 'me', role: 'Owner' },
      can: () => true,
      pendingChallenge: null,
    }),
  );
  jest.spyOn(api, 'get').mockImplementation(async (url) =>
    reply(
      url.includes('catalog')
        ? { villages: [{ id: village, name: 'Vasad', district: 'Anand' }] }
        : {
            items: [{ _id: 'f1', name: 'Ramesh Patel', phone: '5000000001' }],
            pagination: { total: 1 },
          },
    ),
  );
  post = jest.spyOn(api, 'post').mockResolvedValue(reply({}));
});
afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});
const fill = (label, value) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name) => fireEvent.click(screen.getByRole('button', { name }));
const show = () =>
  render(
    <MemoryRouter initialEntries={['/enroll']}>
      <Enroll />
    </MemoryRouter>,
  );

test('generated passwords are strong and different', () => {
  const made = Array.from({ length: 50 }, newPassword);
  expect(made.every(isStrongPassword)).toBe(true);
  expect(new Set(made).size).toBe(50);
});
test('an operator is enrolled with a phone number, then the details can be passed on', async () => {
  show();
  fireEvent.click(screen.getByRole('radio', { name: /Operator/ }));
  fill(/Full name/, 'Kiran Solanki');
  fill(/Email address/, 'kiran@example.com');
  press('Enroll operator');
  screen.getByText('Phone is required.');
  expect(post).not.toHaveBeenCalled();
  fill(/^Phone/, '9000000001');
  press('Enroll operator');
  await screen.findByText(/Kiran Solanki is enrolled as Operator/);
  const [url, sent] = post.mock.calls[0];
  expect(url).toBe('/users');
  expect(sent).toEqual({
    name: 'Kiran Solanki',
    phone: '9000000001',
    email: 'kiran@example.com',
    password: expect.any(String),
    role: 'Operator',
    active: true,
  });
  screen.getByText(new RegExp(sent.password));
  press('Enroll another person');
  expect(screen.getByLabelText(/Full name/).value).toBe('');
  expect(screen.getByLabelText(/First password/).value).not.toBe(sent.password);
});
test('a server refusal keeps what was typed', async () => {
  post.mockRejectedValue({
    response: { data: { error: { message: 'This email is already used.' } } },
  });
  show();
  fill(/Full name/, 'Asha');
  fill(/Email address/, 'asha@example.com');
  press('Enroll staff');
  await screen.findByRole('alert');
  expect(screen.getByLabelText(/Full name/).value).toBe('Asha');
});
test('a farmer account needs the farmer record and no employee record', async () => {
  show();
  screen.getByLabelText(/Employee record/);
  fireEvent.click(screen.getByRole('radio', { name: /^Farmer/ }));
  expect(screen.queryByLabelText(/Employee record/)).toBeNull();
  fill(/Full name/, 'Ramesh Patel');
  fill(/Email address/, 'ramesh@example.com');
  press('Enroll farmer');
  screen.getByText('Farmer record is required.');
  fireEvent.focus(screen.getByRole('combobox', { name: 'Farmer record' }));
  fireEvent.mouseDown(await screen.findByRole('option', { name: /Ramesh/ }));
  press('Enroll farmer');
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/users',
      expect.objectContaining({ role: 'Farmer', farmer: 'f1' }),
    ),
  );
  expect(post.mock.calls[0][1]).not.toHaveProperty('employee');
});
test('registration asks for phone and village and never for a role', async () => {
  window.history.replaceState(null, '', '/login?register=1');
  act(() => useAuth.setState({ user: null }));
  const later = new Date(Date.now() + 600000).toISOString();
  post.mockResolvedValue(
    reply({
      challengeId: 'c',
      purpose: 'registration',
      expiresAt: later,
      resendAvailableAt: later,
    }),
  );
  render(<Login />);
  const password = 'Farmer-account-2026';
  fill(/Full name/, 'Meena Parmar');
  fill(/Email address/, 'meena@example.com');
  fill(/Mobile number/, '9000000002');
  await screen.findByRole('option', { name: 'Vasad' });
  fireEvent.change(screen.getByLabelText(/^Village/), {
    target: { value: village },
  });
  fill(/^Password/, password);
  fill(/Confirm password/, password);
  press(/Register and send code/);
  await screen.findByLabelText(/Verification code/);
  expect(post).toHaveBeenCalledWith('/auth/register', {
    name: 'Meena Parmar',
    email: 'meena@example.com',
    phone: '9000000002',
    village,
    password,
    confirmPassword: password,
  });
  post.mockResolvedValue(
    reply({ registrationComplete: true, approvalRequired: true }),
  );
  fill(/Verification code/, '123456');
  press(/Verify and register/);
  await screen.findByText(/Our office will check your details/);
});
