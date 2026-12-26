import { FormSheet } from './form/FormSheet';
import { ErrorState, Loading } from './common';
import { Sheet } from './ui/sheet';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../store/auth';
import { useToasts } from '../store/toasts';
import { api } from '../services/api';
import { money, plural } from '../utils/format';
const later = (value) =>
  new Date(value) > new Date() ? '' : 'Choose a time in the future.';
const pad = (n) => String(n).padStart(2, '0');
/** When the work should be finished, in the format of the date input. */
export function suggestEnd(service, { startAt, quantity }) {
  const amount = Number(quantity);
  const start = new Date(startAt).getTime();
  if (!service || !(amount > 0) || Number.isNaN(start)) return '';
  // Whole quarters of an hour, never shorter than the work.
  const quarter = 900000;
  const end = new Date(
    start + Math.ceil((amount * 3600000) / quarter) * quarter,
  );
  if (Number.isNaN(end.getTime()) || end.getFullYear() > 9999) return '';
  return `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}T${pad(end.getHours())}:${pad(end.getMinutes())}`;
}
/** New bookings start as rental requests (Pending). Pass a service to preselect it. */
export function BookingForm({ service, farmer, onClose, onSaved }) {
  const { data, error, reload } = useApi(service ? null : '/rental-services', {
    active: 'true',
    limit: 100,
  });
  const canPrice = useAuth((s) => s.can('rates:write'));
  const toast = useToasts((s) => s.add);
  const services = service ? [service] : data?.items;
  if (!services)
    return (
      <Sheet title="New booking" onClose={onClose}>
        {error ? <ErrorState message={error} retry={reload} /> : <Loading />}
      </Sheet>
    );
  const chosen = (values) => services.find((s) => s._id === values.service);
  const negotiated = (values) => values.negotiatedRate !== '';
  const fields = [
    {
      key: 'service',
      label: 'Rental service',
      type: 'select',
      required: true,
      wide: true,
      section: 'Service and customer',
      options: services.map((s) => [
        s._id,
        `${s.name} · ${money(s.currentRatePaise)} / hour`,
      ]),
    },
    {
      key: 'farmer',
      label: 'Farmer',
      type: 'reference',
      resource: 'farmers',
      initial: farmer,
      required: true,
      section: 'Service and customer',
    },
    {
      key: 'field',
      label: 'Field',
      type: 'reference',
      resource: 'fields',
      params: (v) => ({ farmer: v.farmer || undefined }),
      when: (v) => Boolean(v.farmer),
      section: 'Service and customer',
      hint: 'Only this farmer’s fields are listed.',
    },
    {
      key: 'source',
      label: 'Request source',
      type: 'select',
      required: true,
      options: ['Phone', 'Missed call', 'WhatsApp', 'Walk-in'],
      section: 'Service and customer',
    },
    {
      key: 'quantity',
      label: 'Estimated hours',
      type: 'number',
      required: true,
      section: 'Schedule',
      hint: 'The invoice uses the measured hours.',
      check: (v) => (Number(v) > 0 ? '' : 'Enter more than zero.'),
    },
    {
      key: 'startAt',
      label: 'Start',
      type: 'datetime-local',
      required: true,
      check: later,
      section: 'Schedule',
    },
    {
      key: 'endAt',
      label: 'End',
      type: 'datetime-local',
      required: true,
      section: 'Schedule',
      hint: 'Filled in from the hours. Change it if the work needs longer.',
      check: (v, all) =>
        all.startAt && v <= all.startAt ? 'End must be after the start.' : '',
    },
    {
      key: 'priority',
      label: 'Priority',
      type: 'select',
      required: true,
      options: [
        ['1', 'High'],
        ['2', 'Normal'],
        ['3', 'Low'],
      ],
      default: '2',
      more: true,
    },
    {
      key: 'season',
      label: 'Season',
      more: true,
      placeholder: 'For example Rabi 2026',
    },
    {
      key: 'groupReference',
      label: 'Group reference',
      required: negotiated,
      more: true,
      hint: 'Use the same reference for farmers booking together.',
    },
    ...(canPrice
      ? [
          {
            key: 'negotiatedRate',
            label: 'Negotiated group rate (₹)',
            type: 'money',
            more: true,
            placeholder: 'Standard rate',
          },
          {
            key: 'pricingReason',
            label: 'Reason for this rate',
            required: true,
            minLength: 3,
            when: negotiated,
            more: true,
          },
          {
            key: 'discount',
            label: 'Agreed discount (₹)',
            type: 'money',
            more: true,
          },
        ]
      : []),
  ];
  async function save(values) {
    const payload = {
      farmer: values.farmer,
      service: values.service,
      source: values.source,
      priority: Number(values.priority),
      season: values.season,
      groupReference: values.groupReference,
      startAt: new Date(values.startAt).toISOString(),
      endAt: new Date(values.endAt).toISOString(),
      quantity: Number(values.quantity),
      ...(values.field ? { field: values.field } : {}),
      ...(Number(values.discount)
        ? { discountPaise: Math.round(Number(values.discount) * 100) }
        : {}),
      ...(negotiated(values)
        ? {
            negotiatedRatePaise: Math.round(
              Number(values.negotiatedRate) * 100,
            ),
            pricingReason: values.pricingReason,
          }
        : {}),
    };
    await api.post('/bookings', payload);
    toast('Booking saved with today’s rate.');
    onSaved?.();
  }
  return (
    <FormSheet
      title={service ? `Book ${service.name}` : 'New booking'}
      description="The booking is confirmed once a machine is reserved for it."
      fields={fields}
      initial={{
        service: service?._id || '',
        farmer: farmer?._id || '',
        field: '',
        source: 'Phone',
        startAt: '',
        endAt: '',
        quantity: 1,
        priority: '2',
        season: '',
        groupReference: '',
        negotiatedRate: '',
        pricingReason: '',
        discount: '',
        suggestedEnd: '',
      }}
      onChange={(next, key) => {
        if (key === 'farmer') return { ...next, field: '' };
        if (!['service', 'startAt', 'quantity'].includes(key)) return next;
        // An end the person typed is theirs; only our own suggestion moves.
        if (next.endAt && next.endAt !== next.suggestedEnd) return next;
        const end = suggestEnd(chosen(next), next);
        return end ? { ...next, endAt: end, suggestedEnd: end } : next;
      }}
      submitLabel="Create booking"
      onSubmit={save}
      onClose={onClose}
    >
      {(values) => {
        const item = chosen(values);
        if (!item) return null;
        const rate = negotiated(values)
          ? Number(values.negotiatedRate) * 100
          : item.currentRatePaise;
        const total = Math.round(Number(values.quantity) * rate);
        const discount = Math.min(
          total,
          Math.round(Number(values.discount || 0) * 100),
        );
        return (
          <p className="booking-total">
            <span>
              Estimate · {plural(Number(values.quantity) || 0, 'hour')} at{' '}
              {money(rate)}
              {discount > 0 && `, less ${money(discount)}`}
            </span>
            <strong>{money(total - discount)}</strong>
          </p>
        );
      }}
    </FormSheet>
  );
}
