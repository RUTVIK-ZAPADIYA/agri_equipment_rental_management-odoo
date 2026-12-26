import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Sheet } from './ui/sheet';
import { Button } from './ui/button';
import { ActionForm } from './ActionForm';
import { AutomationSection } from './AutomationSection';
import { Badge, Details, Timeline } from './common';
import { allocationOf, bookingActions, priorities } from '../modules/bookings';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../store/auth';
import { datetime, money, number } from '../utils/format';
const steps = ['Pending', 'Confirmed', 'In Progress', 'Completed'];
const words = {
  confirm: 'Confirmed',
  cancel: 'Cancelled',
  reschedule: 'Rescheduled',
  release: 'Allocation released',
  reassign: 'Machine or operator changed',
  prioritize: 'Moved to the front of the queue',
};
export function StatusSteps({ steps: names, at, stopped }) {
  const position = names.indexOf(at);
  return stopped ? (
    <p className="stopped-note">This record was {at.toLowerCase()}.</p>
  ) : (
    <ol className="steps" aria-label="Progress">
      {names.map((name, i) => (
        <li
          key={name}
          className={i <= position ? 'done' : ''}
          aria-current={i === position ? 'step' : undefined}
        >
          {name}
        </li>
      ))}
    </ol>
  );
}
export function BookingSheet({ booking: b, onClose, onSaved }) {
  const can = useAuth((s) => s.can);
  const navigate = useNavigate();
  const [action, setAction] = useState(null);
  const farmer = useApi(
    b.farmer && can('farmers:read') ? `/farmers/${b.farmer._id}` : null,
  );
  const actions = bookingActions(b, can);
  const estimate = Math.max(
    0,
    Math.round(b.agreedRatePaise * b.quantity) - (b.discountPaise || 0),
  );
  return (
    <>
      <Sheet
        title={b.number}
        description={[b.service?.name, datetime(b.startAt)]
          .filter(Boolean)
          .join(' · ')}
        badge={<Badge>{b.status}</Badge>}
        onClose={onClose}
        footer={
          actions.length > 0 &&
          [...actions].reverse().map((a) => (
            <Button
              key={a.label}
              variant={a.primary ? 'default' : 'outline'}
              onClick={() => setAction(a.action)}
            >
              <a.icon size={16} />
              {a.label}
            </Button>
          ))
        }
      >
        <StatusSteps
          steps={steps}
          at={b.status}
          stopped={b.status === 'Cancelled'}
        />
        <h3 className="sub-title">Customer and work</h3>
        <Details
          items={[
            [
              'Farmer',
              b.farmer ? (
                <Link to={`/farmers/${b.farmer._id}`}>{b.farmer.name}</Link>
              ) : (
                'Archived farmer'
              ),
            ],
            ['Phone', farmer.data?.phone],
            ['Village', farmer.data?.village?.name],
            [
              'Field',
              b.field && (
                <Link to={`/fields/${b.field._id}`}>
                  {[b.field.identifier, b.field.location]
                    .filter(Boolean)
                    .join(' · ')}
                </Link>
              ),
            ],
            ['Service', b.service?.name],
            ['Machine and operator', allocationOf(b)],
          ]}
        />
        <h3 className="sub-title">Schedule</h3>
        <Details
          items={[
            ['Start', datetime(b.startAt)],
            ['End', datetime(b.endAt)],
            ['Priority', priorities[b.priority ?? 2]],
            ['Request source', b.source],
            ['Season', b.season],
            ['Requested on', datetime(b.createdAt)],
          ]}
        />
        <h3 className="sub-title">Agreed price</h3>
        <Details
          items={[
            [
              'Rate',
              `${money(b.agreedRatePaise)} / ${b.rateUnit.toLowerCase()}`,
            ],
            ['Estimated quantity', number(b.quantity)],
            ['Discount', b.discountPaise ? money(b.discountPaise) : 'None'],
            ['Estimate', money(estimate)],
            b.groupReference && [
              'Group',
              <button
                key="g"
                type="button"
                className="text-link"
                onClick={() => {
                  onClose();
                  navigate(
                    `/bookings?group=${encodeURIComponent(b.groupReference)}`,
                  );
                }}
              >
                {b.groupReference}
              </button>,
            ],
            b.pricingReason && ['Reason for rate', b.pricingReason],
          ]}
        />
        <AutomationSection booking={b._id} />
        <h3 className="sub-title">History</h3>
        <Timeline
          items={[
            {
              title: 'Request received',
              time: datetime(b.createdAt),
              note: b.source,
            },
            ...(b.history || []).map((h) => ({
              id: h._id,
              title: words[h.action] || h.action,
              time: datetime(h.at),
              state: h.action === 'cancel' ? 'stopped' : 'done',
              note: [
                h.reason,
                h.action === 'reschedule' && `Was ${datetime(h.previousStart)}`,
              ]
                .filter(Boolean)
                .join(' · '),
            })),
          ]}
        />
      </Sheet>
      {action && (
        <ActionForm
          action={action}
          onClose={() => setAction(null)}
          onSaved={() => {
            onSaved?.();
            onClose();
          }}
        />
      )}
    </>
  );
}
