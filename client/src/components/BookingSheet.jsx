import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Sheet } from './ui/sheet';
import { ActionForm } from './ActionForm';
import { Badge, Details, Timeline } from './common';
import { FieldWork } from './FieldWork';
import { SheetActions } from './SheetActions';
import {
  allocationOf,
  bookingActions,
  priorities,
  progressOf,
} from '../modules/bookings';
import { jobActions } from '../modules/operations';
import { useApi } from '../hooks/useApi';
import { useJob } from '../hooks/useJob';
import { useAuth } from '../store/auth';
import { datetime, money, plural } from '../utils/format';
/** One line from the request to the bill, with the steps this work needs. */
const stepsOf = (job) => [
  'Pending',
  'Confirmed',
  'In Progress',
  ...(job ? ['Awaiting confirmation'] : []),
  ...(job?.requiresVerification ? ['Awaiting verification'] : []),
  'Completed',
];
const words = {
  confirm: 'Confirmed',
  cancel: 'Cancelled',
  reschedule: 'Rescheduled',
  release: 'Allocation released',
  reassign: 'Machine or operator changed',
  prioritize: 'Served before others',
  hourly: 'Changed to hourly charging',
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
  const [opened] = useState(() => new Date());
  const farmer = useApi(
    b.farmer && can('farmers:read') ? `/farmers/${b.farmer._id}` : null,
  );
  const { job, reload } = useJob(b);
  const work = (job ? jobActions(job, b) : [])
    .filter((a) => !a.permission || can(a.permission))
    // Work cannot start before its booked time.
    .filter(
      (a) =>
        job.status !== 'Scheduled' ||
        new Date(b.startAt) <= opened ||
        a.permission,
    )
    .map((a, i) => ({ label: a.title, primary: i === 0, action: a }));
  const actions = [...work, ...bookingActions(b, can)].map((a) => ({
    ...a,
    onSelect: () => setAction(a.action),
  }));
  const status = progressOf(b);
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
        badge={<Badge>{status}</Badge>}
        onClose={onClose}
        footer={actions.length > 0 && <SheetActions actions={actions} />}
      >
        <StatusSteps
          steps={stepsOf(job)}
          // Work sent back waits where the farmer’s answer did.
          at={status === 'Returned' ? 'Awaiting confirmation' : status}
          stopped={b.status === 'Cancelled'}
        />
        {job && <FieldWork job={job} onChange={reload} />}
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
                <Link to={`/farmers/${b.farmer?._id}?tab=fields`}>
                  {[b.field.identifier, b.field.location]
                    .filter(Boolean)
                    .join(' · ')}
                </Link>
              ),
            ],
            ['Service', b.service?.name],
            !job && [
              b.toolHire ? 'Tool' : 'Machine and operator',
              allocationOf(b),
            ],
            !b.allocated &&
              b.queue?.reason && ['Waiting because', b.queue.reason, true],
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
            ['Booked for', plural(b.quantity, b.rateUnit.toLowerCase())],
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
