import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from './ui/dialog';
import { Button } from './ui/button';
import { FieldInput } from './common';
import { ReferenceSelect } from './ReferenceSelect';
import { useAuth } from '../store/auth';
import { useToasts } from '../store/toasts';
import { api } from '../services/api';
import { errorMessage, money } from '../utils/format';
export function BookingForm({ service, onClose, onSaved }) {
  const [values, setValues] = useState({
    farmer: '',
    startAt: '',
    endAt: '',
    quantity: 1,
    negotiatedRate: '',
    groupReference: '',
    pricingReason: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canNegotiate = useAuth((s) => s.can('rates:write'));
  const toast = useToasts((s) => s.add);
  const change = (key) => (e) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = {
        farmer: values.farmer,
        service: service._id,
        startAt: new Date(values.startAt).toISOString(),
        endAt: new Date(values.endAt).toISOString(),
        quantity: Number(values.quantity),
      };
      if (values.negotiatedRate !== '')
        Object.assign(payload, {
          negotiatedRatePaise: Math.round(Number(values.negotiatedRate) * 100),
          groupReference: values.groupReference,
          pricingReason: values.pricingReason,
        });
      await api.post('/bookings', payload);
      toast('Booking created with the agreed rate saved.');
      onSaved?.();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogTitle className="dialog-title">Book {service.name}</DialogTitle>
        <DialogDescription className="dialog-description">
          Standard rate: {money(service.currentRatePaise)} /{' '}
          {service.unit.toLowerCase()}. Equipment scheduling follows in Phase 2.
        </DialogDescription>
        <form onSubmit={submit}>
          <div className="form-grid">
            <FieldInput label="Farmer" required>
              <ReferenceSelect
                resource="farmers"
                label="Farmer"
                value={values.farmer}
                onChange={(farmer) => setValues((v) => ({ ...v, farmer }))}
                required
              />
            </FieldInput>
            <FieldInput
              label={`Quantity (${service.unit.toLowerCase()}s)`}
              required
            >
              <input
                type="number"
                min="0.001"
                step="any"
                value={values.quantity}
                onChange={change('quantity')}
                required
              />
            </FieldInput>
            <FieldInput label="Start" required>
              <input
                type="datetime-local"
                value={values.startAt}
                onChange={change('startAt')}
                required
              />
            </FieldInput>
            <FieldInput label="End" required>
              <input
                type="datetime-local"
                value={values.endAt}
                onChange={change('endAt')}
                required
              />
            </FieldInput>
            {canNegotiate && (
              <>
                <FieldInput label="Negotiated group rate (₹)">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={values.negotiatedRate}
                    onChange={change('negotiatedRate')}
                    placeholder="Use standard rate"
                  />
                </FieldInput>
                <FieldInput
                  label="Group reference"
                  required={values.negotiatedRate !== ''}
                >
                  <input
                    value={values.groupReference}
                    onChange={change('groupReference')}
                    required={values.negotiatedRate !== ''}
                  />
                </FieldInput>
                <FieldInput
                  label="Pricing reason"
                  required={values.negotiatedRate !== ''}
                >
                  <input
                    minLength={3}
                    value={values.pricingReason}
                    onChange={change('pricingReason')}
                    required={values.negotiatedRate !== ''}
                  />
                </FieldInput>
              </>
            )}
          </div>
          <p className="booking-total">
            Agreed estimate{' '}
            <strong>
              {money(
                Math.round(
                  Number(values.quantity) *
                    (values.negotiatedRate === ''
                      ? service.currentRatePaise
                      : Number(values.negotiatedRate) * 100),
                ),
              )}
            </strong>
          </p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="dialog-actions">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button disabled={busy}>
              {busy ? 'Creating…' : 'Create booking'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
