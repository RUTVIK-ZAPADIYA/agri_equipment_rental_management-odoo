import { useSearchParams } from 'react-router-dom';
import { Clock } from 'lucide-react';
import {
  EmptyState,
  ErrorState,
  FieldInput,
  Loading,
  PageHeader,
  Panel,
} from '../components/common';
import { ReferenceSelect } from '../components/ReferenceSelect';
import { SimpleTable } from '../components/table/DataTable';
import { col } from '../components/table/columns';
import { useApi } from '../hooks/useApi';
import { number } from '../utils/format';
const columns = [
  col('at', 'Date', 'datetime'),
  col('hours', 'Meter reading', 'hours'),
  col('source', 'Source', 'badge'),
  col('note', 'Details'),
];
export function EngineHours() {
  const [params, setParams] = useSearchParams();
  const equipment = params.get('equipment') || '';
  const { data, error, reload } = useApi(
    equipment ? '/portal/engine-hours' : null,
    { equipment },
  );
  return (
    <>
      <PageHeader
        title="Engine hours"
        description="Meter readings from field jobs, inspections and diesel fills."
      />
      <div className="picker">
        <FieldInput label="Machine">
          <ReferenceSelect
            resource="equipment"
            label="Machine"
            value={equipment}
            onChange={(id) => setParams(id ? { equipment: id } : {})}
          />
        </FieldInput>
      </div>
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : !equipment ? (
        <EmptyState
          icon={Clock}
          title="Choose a machine"
          description="Its latest readings appear here."
        />
      ) : !data ? (
        <Loading rows={5} />
      ) : (
        <Panel
          title={`${data.equipment.code} · ${data.equipment.name}`}
          description={`${number(data.equipment.engineHours)} h on the meter now`}
          flush
        >
          <SimpleTable
            columns={columns}
            rows={data.readings}
            empty={{
              title: 'No readings yet',
              description:
                'Completed jobs, inspections and diesel fills add readings.',
            }}
          />
        </Panel>
      )}
    </>
  );
}
