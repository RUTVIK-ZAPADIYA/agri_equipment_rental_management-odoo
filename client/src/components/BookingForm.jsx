import { FormSheet } from './form/FormSheet';
import { ErrorState, Loading } from './common';
import { Sheet } from './ui/sheet';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../store/auth';
import { useToasts } from '../store/toasts';
import { api } from '../services/api';
import { money } from '../utils/format';
const later = (value) =>
  new Date(value) > new Date() ? '' : 'Choose a time in the future.';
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
        `${s.name} · ${money(s.currentRatePaise)} / ${s.unit.toLowerCase()}`,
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
      check: (v, all) =>
        all.startAt && v <= all.startAt ? 'End must be after the start.' : '',
    },
    {
      key: 'quantity',
      label: 'Estimated quantity',
      type: 'number',
      required: true,
      section: 'Schedule',
      hint: 'In the billing unit of the service. The invoice uses the measured quantity.',
      check: (v) => (Number(v) > 0 ? '' : 'Enter more than zero.'),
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
      section: 'Schedule',
    },
    {
      key: 'season',
      label: 'Season',
      section: 'Schedule',
      placeholder: 'For example Rabi 2026',
    },
    {
      key: 'groupReference',
      label: 'Group reference',
      required: negotiated,
      section: 'Pricing and group',
      hint: 'Use the same reference for farmers booking together.',
    },
    ...(canPrice
      ? [
          {
            key: 'negotiatedRate',
            label: 'Negotiated group rate (₹)',
            type: 'money',
            section: 'Pricing and group',
            placeholder: 'Standard rate',
          },
          {
            key: 'pricingReason',
            label: 'Reason for this rate',
            required: true,
            minLength: 3,
            when: negotiated,
            section: 'Pricing and group',
          },
          {
            key: 'discount',
            label: 'Agreed discount (₹)',
            type: 'money',
            section: 'Pricing and group',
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
    toast('Request registered in order of arrival. The rate is saved with it.');
    onSaved?.();
  }
  return (
    <FormSheet
      title={service ? `Book ${service.name}` : 'New booking'}
      description="With automation on, it is confirmed as soon as a machine and an operator are reserved."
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
      }}
      onChange={(next, key) =>
        key === 'farmer' ? { ...next, field: '' } : next
      }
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
              Estimate · {values.quantity || 0} {item.unit.toLowerCase()}
              {Number(values.quantity) === 1 ? '' : 's'} at {money(rate)}
              {discount > 0 && `, less ${money(discount)}`}
            </span>
            <strong>{money(total - discount)}</strong>
          </p>
        );
      }}
    </FormSheet>
  );
}
