import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Navigation,
  Phone,
  Siren,
  TriangleAlert,
  Truck,
} from 'lucide-react';
import { ConfirmationLink } from '../../components/ConfirmationLink';
import { Badge, Details, EmptyState, Timeline } from '../../components/common';
import { acres, number, plural, time } from '../../utils/format';
import {
  mapsLink,
  place,
  startBlocker,
  stateOf,
  useJobs,
  when,
} from './jobView';
import { Gate, Unsent } from './parts';
import { PhotoButton } from './PhotoButton';
import { WorkForm } from './WorkForm';
import { useToasts } from '../../store/toasts';
import { useField } from './store';
const stages = [
  ['Scheduled', 'Assigned'],
  ['In Progress', 'Working'],
  ['Awaiting confirmation', 'Farmer confirms'],
  ['Awaiting verification', 'Office checks'],
  ['Completed', 'Finished'],
];
function Stages({ job }) {
  const list = stages.filter(
    ([s]) => s !== 'Awaiting verification' || job.requiresVerification,
  );
  const at = list.findIndex(
    ([s]) => s === (job.status === 'Returned' ? 'In Progress' : job.status),
  );
  if (at < 0) return null;
  return (
    <ol className="op-stages">
      {list.map(([status, label], i) => (
        <li
          key={status}
          className={
            i < at || job.status === 'Completed' ? 'done' : i === at ? 'at' : ''
          }
          aria-current={i === at ? 'step' : undefined}
        >
          <i>
            {i < at || job.status === 'Completed' ? <Check size={13} /> : i + 1}
          </i>
          {label}
        </li>
      ))}
    </ol>
  );
}
function Progress({ items }) {
  return (
    <section>
      <h2>Progress</h2>
      <Timeline
        items={items.map((p) => ({
          id: p._id,
          title:
            [
              p.areaAcres > 0 && acres(p.areaAcres),
              p.engineHours != null && `${number(p.engineHours)} h`,
              p.fuelLitres != null && `${number(p.fuelLitres)} L diesel`,
            ]
              .filter(Boolean)
              .join(' · ') || 'Note',
          time: time(p.at),
          note: p.notes,
        }))}
      />
    </section>
  );
}
/** The office is waiting for this answer, so it comes before anything else. */
function Duty({ job }) {
  const submit = useField((s) => s.submit);
  const toast = useToasts((s) => s.add);
  const answer = (command) =>
    submit(command, job).catch(() =>
      toast('This phone could not save your answer.', 'error'),
    );
  if (job.status !== 'Scheduled' || !job.duty) return null;
  const { state } = job.duty;
  if (state === 'Assigned')
    return (
      <button
        type="button"
        className="op-button"
        onClick={() => answer('acknowledge')}
      >
        <Check size={20} />
        Acknowledge duty
      </button>
    );
  if (state === 'Acknowledged')
    return (
      <button
        type="button"
        className="op-button light"
        onClick={() => answer('enRoute')}
      >
        <Truck size={20} />I am on my way
      </button>
    );
  return null;
}
function Actions({ job, jobs, open }) {
  const online = useField((s) => s.state === 'online');
  if (job.problem)
    return (
      <Link className="op-button" to="/sync">
        <TriangleAlert size={20} />
        Resolve the entry that was not accepted
      </Link>
    );
  if (job.status === 'Scheduled') {
    const blocker = startBlocker(job, jobs);
    return (
      <>
        {blocker && <p className="op-hint">{blocker}</p>}
        <button
          type="button"
          className="op-button"
          disabled={Boolean(blocker)}
          onClick={() => open('start')}
        >
          Start work
        </button>
      </>
    );
  }
  if (job.status === 'In Progress') {
    const missing =
      job.photosRequired && !job.photos?.length && !job.queuedPhotos;
    return (
      <>
        <div className="op-pair">
          <button
            type="button"
            className="op-button light"
            onClick={() => open('progress')}
          >
            Record progress
          </button>
          <PhotoButton job={job} />
        </div>
        {missing && (
          <p className="op-hint">
            Take at least one photograph before completing this job.
          </p>
        )}
        <button
          type="button"
          className="op-button"
          disabled={missing}
          onClick={() => open('finish')}
        >
          Complete work
        </button>
      </>
    );
  }
  if (job.status === 'Returned')
    return (
      <>
        <PhotoButton job={job} />
        <button
          type="button"
          className="op-button"
          onClick={() => open('resubmit')}
        >
          Correct measurements
        </button>
      </>
    );
  if (job.status === 'Awaiting confirmation')
    return job.unsent || !online ? (
      <p className="op-hint">
        The farmer can confirm once this job has been sent. Connect to get the
        confirmation link.
      </p>
    ) : (
      <ConfirmationLink job={job._id} />
    );
  return null;
}
export function JobScreen() {
  const { id } = useParams();
  const jobs = useJobs();
  const [form, setForm] = useState(null);
  const job = jobs.find((j) => j._id === id);
  const back = (
    <Link className="op-back" to="/jobs">
      <ArrowLeft size={18} />
      My jobs
    </Link>
  );
  if (!job)
    return (
      <>
        {back}
        <Gate>
          <EmptyState
            title="This job is no longer assigned to you"
            description="The office may have moved it. Entries you saved are still listed under Unsent."
          />
        </Gate>
      </>
    );
  const maps = mapsLink(job);
  const working = ['Scheduled', 'In Progress'].includes(job.status);
  const measured = !working && job.status !== 'Cancelled';
  return (
    <>
      {back}
      <div className="op-title">
        <h1>{job.service || 'Field work'}</h1>
        <Badge>{stateOf(job)}</Badge>
      </div>
      <Unsent job={job} />
      <Stages job={job} />
      {job.status === 'Returned' && job.reviewNote && (
        <p className="op-note bad">
          <strong>The office asks for a correction</strong>
          {job.reviewNote}
        </p>
      )}
      {job.status === 'Cancelled' && (
        <p className="op-note bad">
          <strong>
            {stateOf(job) === 'Reassigned'
              ? 'This duty was given to someone else'
              : 'This duty was cancelled'}
          </strong>
          {job.duty?.reason || 'You do not need to do anything.'}
        </p>
      )}
      <Duty job={job} />
      {job.instructions && working && (
        <p className="op-note">
          <strong>Instruction from the office</strong>
          {job.instructions}
        </p>
      )}
      <div className="op-pair">
        {job.farmer?.phone && (
          <a className="op-button light" href={`tel:${job.farmer.phone}`}>
            <Phone size={20} />
            Call farmer
          </a>
        )}
        {maps && (
          <a
            className="op-button light"
            href={maps}
            target="_blank"
            rel="noreferrer"
          >
            <Navigation size={20} />
            Navigate
          </a>
        )}
      </div>
      <Actions job={job} jobs={jobs} open={setForm} />
      <section>
        <h2>Job details</h2>
        <Details
          items={[
            ['Job', job.number],
            ['Duty', job.duty?.number],
            ['Farmer', job.farmer?.name],
            ['Phone', job.farmer?.phone],
            [
              'Village',
              [job.village?.name, job.village?.district]
                .filter(Boolean)
                .join(', '),
            ],
            ['Field', job.field?.identifier],
            ['Field size', job.field && acres(job.field.areaAcres)],
            ['Field location', job.field?.location, true],
            ['Crop', job.field?.crop],
            [
              'Machine',
              job.equipment && `${job.equipment.name} (${job.equipment.code})`,
            ],
            ['Booked time', when(job), true],
            [
              'Expected work',
              job.expectedQuantity &&
                plural(
                  job.expectedQuantity,
                  (job.unit || 'Hour').toLowerCase(),
                ),
            ],
            [
              'Start reading',
              job.status !== 'Scheduled' &&
                job.startReading != null &&
                `${number(job.startReading)} h`,
            ],
            ['End reading', measured && `${number(job.endReading)} h`],
            [
              'Area covered',
              measured && job.areaAcres > 0 && acres(job.areaAcres),
            ],
            ['Working time', measured && `${number(job.workingHours)} h`],
          ].filter(([, value]) => value)}
        />
      </section>
      {job.progress?.length > 0 && <Progress items={job.progress} />}
      {job.photos?.length > 0 && (
        <section>
          <h2>Photographs sent</h2>
          <div className="photos">
            {job.photos.map((src, i) => (
              <img
                key={src}
                src={src}
                alt={`Field photograph ${i + 1} at ${place(job)}`}
              />
            ))}
          </div>
        </section>
      )}
      {working && (
        <button
          type="button"
          className="op-button danger"
          onClick={() => setForm('reportBreakdown')}
        >
          <Siren size={20} />
          Report a breakdown
        </button>
      )}
      {form && (
        <WorkForm command={form} job={job} onClose={() => setForm(null)} />
      )}
    </>
  );
}
