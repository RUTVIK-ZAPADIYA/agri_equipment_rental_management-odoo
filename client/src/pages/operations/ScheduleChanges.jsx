import { Panel } from '../../components/common';
import { SimpleTable } from '../../components/table/DataTable';
import { col } from '../../components/table/columns';
import { Button } from '../../components/ui/button';
import { useApi } from '../../hooks/useApi';
import { useLive } from '../../hooks/useLive';
import { automationTabs } from '../../modules/automation';
const { columns, rowActions } = automationTabs.proposals;
/** New times suggested after a breakdown, an absence or rain. Someone decides each one. */
export function ScheduleChanges({ revision, onDecide }) {
  const { data, reload } = useApi(
    '/operations/proposals',
    { status: 'Open', limit: 20 },
    { revision },
  );
  useLive(reload);
  if (!data?.items.length) return null;
  return (
    <Panel
      className="schedule-changes"
      title="Schedule changes to approve"
      description="The agreed time no longer works. The farmer is told once you accept."
      flush
    >
      <SimpleTable
        rows={data.items}
        columns={[
          ...columns.filter((c) => !c.optional && c.key !== 'status'),
          col('decide', '', null, {
            value: () => '',
            align: 'right',
            render: (p) => (
              <span className="row-actions">
                {rowActions(p).map((a, i) => (
                  <Button
                    key={a.title}
                    size="sm"
                    variant={i ? 'outline' : 'default'}
                    onClick={() => onDecide(a)}
                  >
                    {i ? 'Keep' : 'Accept'}
                  </Button>
                ))}
              </span>
            ),
          }),
        ]}
      />
    </Panel>
  );
}
