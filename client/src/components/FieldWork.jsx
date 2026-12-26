import { Link } from 'react-router-dom';
import { ConfirmationLink } from './ConfirmationLink';
import { Details, Timeline } from './common';
import { Photos } from './Photos';
import { useAuth } from '../store/auth';
import { acres, datetime, number, plural } from '../utils/format';
const hours = (value) => (value == null ? null : `${number(value)} h`);
/** Who does the work, what was measured and what is still missing. */
export function FieldWork({ job: j, onChange }) {
  const can = useAuth((s) => s.can);
  const { measured } = j;
  return (
    <>
      <h3 className="sub-title">Field work</h3>
      {j.status === 'Awaiting confirmation' && <ConfirmationLink job={j._id} />}
      {j.recordedOffline && (
        <p className="sheet-note">
          Recorded without a connection and received later. Times come from the
          operator’s device, so check them before approving.
        </p>
      )}
      <Details
        items={[
          [
            'Machine',
            j.equipment && can('equipment:read') ? (
              <Link to={`/equipment/${j.equipment._id}`}>
                {j.equipment.name}
              </Link>
            ) : (
              j.equipment?.name
            ),
          ],
          ['Operator', j.employee?.name],
          j.startedAt && ['Started', datetime(j.startedAt)],
          j.startedAt && ['Starting reading', hours(j.startReading)],
          j.completedAt && ['Finished', datetime(j.completedAt)],
          j.completedAt && ['Ending reading', hours(j.endReading)],
          measured && [
            'Measured',
            plural(measured.quantity, measured.unit.toLowerCase()),
          ],
          j.areaAcres > 0 && ['Area covered', acres(j.areaAcres)],
          j.fuelLitres > 0 && ['Fuel used', `${number(j.fuelLitres)} L`],
          measured?.confirmedAt && [
            'Confirmed by',
            [measured.confirmedByName, datetime(measured.confirmedAt)]
              .filter(Boolean)
              .join(', '),
          ],
          j.verifiedAt && [
            'Checked by',
            [j.verifiedBy?.name, datetime(j.verifiedAt)]
              .filter(Boolean)
              .join(', '),
          ],
          j.instructions && ['Instructions', j.instructions, true],
          j.reviewNote && ['Review note', j.reviewNote, true],
          j.notes && ['Notes', j.notes, true],
        ]}
      />
      {j.progress?.length > 0 && (
        <>
          <h3 className="sub-title">Progress</h3>
          <Timeline
            items={j.progress.map((p) => ({
              id: p._id,
              title:
                [
                  hours(p.engineHours),
                  p.areaAcres > 0 && acres(p.areaAcres),
                  p.fuelLitres != null && `${number(p.fuelLitres)} L`,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Note',
              time: [datetime(p.at), p.recordedBy?.name]
                .filter(Boolean)
                .join(' · '),
              note: p.notes,
            }))}
          />
        </>
      )}
      {(j.status === 'In Progress' || j.photos?.length > 0) && (
        <>
          <h3 className="sub-title">Photographs</h3>
          <Photos
            row={j}
            resource="jobs"
            editable={j.status === 'In Progress'}
            onChange={onChange}
          />
        </>
      )}
    </>
  );
}
