import { jest, test, expect, afterEach } from '@jest/globals';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ActionForm } from '../src/components/ActionForm';
import { ForgotPassword } from '../src/components/ForgotPassword';
import { ResourceForm } from '../src/components/ResourceForm';
import { modules } from '../src/modules/config';
import { api } from '../src/services/api';
import { TextEncoder } from 'node:util';
import { areas } from '../src/modules/operations';
// jsdom does not provide the encoder that every browser has.
globalThis.TextEncoder ??= TextEncoder;
afterEach(() => jest.restoreAllMocks());
test('retrying a failed receipt preserves the idempotency key and paise', async () => {
  const post = jest
    .spyOn(api, 'post')
    .mockRejectedValueOnce(new Error())
    .mockResolvedValue({});
  const action = areas.billing.rowActions('invoices', {
    _id: 'invoice',
    status: 'Issued',
  })[0];
  const onSaved = jest.fn();
  render(<ActionForm action={action} onSaved={onSaved} onClose={() => {}} />);
  fireEvent.change(screen.getByRole('spinbutton'), {
    target: { value: '125.25' },
  });
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Cash' } });
  fireEvent.click(screen.getByText('Confirm'));
  await screen.findByRole('alert');
  fireEvent.click(screen.getByText('Confirm'));
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(post.mock.calls[0][1]).toEqual(post.mock.calls[1][1]);
  expect(post.mock.calls[0][1].amountPaise).toBe(12525);
});
test('the choice of a mechanic asks only for active mechanics', async () => {
  const get = jest
    .spyOn(api, 'get')
    .mockResolvedValue({ data: { data: { items: [] } } });
  const action = areas.maintenance
    .rowActions('repairs', { _id: 'r', status: 'Reported' })
    .find((a) => a.url.endsWith('assignRepair'));
  render(<ActionForm action={action} onSaved={() => {}} onClose={() => {}} />);
  fireEvent.focus(screen.getByRole('combobox', { name: 'Mechanic' }));
  await waitFor(() => expect(get).toHaveBeenCalled());
  expect(get.mock.calls[0][0]).toBe('/operations/employees');
  expect(get.mock.calls[0][1].params).toMatchObject({
    jobTitle: 'Mechanic',
    active: 'true',
  });
});
test('password reset requests a code, rejects weak passwords and submits the challenge', async () => {
  const post = jest.spyOn(api, 'post').mockResolvedValue({
    data: {
      data: {
        challengeId: 'challenge',
        message: 'A code will arrive shortly.',
        expiresAt: new Date(Date.now() + 600000).toISOString(),
        resendAvailableAt: new Date(Date.now() + 60000).toISOString(),
      },
    },
  });
  render(<ForgotPassword initialEmail="user@agri.test" onBack={() => {}} />);
  fireEvent.click(screen.getByText('Send reset code'));
  const type = (label, value) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  await screen.findByLabelText(/^Reset code/);
  type(/^Reset code/, '123456');
  type(/^New password/, 'weakpassword');
  type(/^Confirm new password/, 'weakpassword');
  fireEvent.click(screen.getByText('Reset password'));
  await screen.findByRole('alert');
  expect(post).toHaveBeenCalledTimes(1);
  const password = 'Replacement-test-2026';
  type(/^New password/, password);
  type(/^Confirm new password/, password);
  fireEvent.click(screen.getByText('Reset password'));
  await screen.findByText('Password reset complete');
  expect(post.mock.calls).toEqual([
    ['/auth/forgot-password', { email: 'user@agri.test' }],
    [
      '/auth/reset-password',
      {
        challengeId: 'challenge',
        otp: '123456',
        password,
        confirmPassword: password,
      },
    ],
  ]);
});
test('a village is added from the state and district directory', async () => {
  const post = jest.spyOn(api, 'post').mockResolvedValue({});
  const original = globalThis.fetch;
  globalThis.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ Gujarat: { Rajkot: ['Gondal', 'Jetpur'] } }),
  });
  try {
    render(
      <ResourceForm
        resource="villages"
        config={modules.villages}
        onClose={() => {}}
      />,
    );
    const pick = async (label, value) => {
      await screen.findByRole('option', { name: value });
      fireEvent.change(screen.getByRole('combobox', { name: label }), {
        target: { value },
      });
    };
    await pick('State / Union territory', 'Gujarat');
    await pick('District', 'Rajkot');
    fireEvent.click(screen.getByRole('button', { name: 'Add village' }));
    expect(post).not.toHaveBeenCalled();
    await pick('Village / City', 'Gondal');
    fireEvent.click(screen.getByRole('button', { name: 'Add village' }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post.mock.calls[0]).toEqual([
      '/villages',
      expect.objectContaining({
        state: 'Gujarat',
        district: 'Rajkot',
        name: 'Gondal',
      }),
    ]);
  } finally {
    globalThis.fetch = original;
  }
});
