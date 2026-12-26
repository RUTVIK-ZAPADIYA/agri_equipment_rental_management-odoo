import { jest, test, expect, afterEach } from '@jest/globals';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ActionForm } from '../src/components/ActionForm';
import { Recovery } from '../src/pages/Recovery';
import { api } from '../src/services/api';
import { areas } from '../src/modules/operations';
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
test('password recovery sends the email and accepts a single-use reset code', async () => {
  const post = jest.spyOn(api, 'post').mockResolvedValue({});
  render(<Recovery onBack={() => {}} />);
  fireEvent.change(screen.getByLabelText('Account email'), {
    target: { value: 'user@agri.test' },
  });
  fireEvent.click(screen.getByText('Send reset code'));
  fireEvent.change(await screen.findByLabelText('Email reset code'), {
    target: { value: 'a'.repeat(43) },
  });
  fireEvent.change(screen.getByLabelText('New password'), {
    target: { value: 'Replacement-test-password' },
  });
  fireEvent.click(screen.getByText('Save new password'));
  await screen.findByRole('status');
  expect(post.mock.calls.map((args) => args[0])).toEqual([
    '/auth/forgot-password',
    '/auth/reset-password',
  ]);
});
