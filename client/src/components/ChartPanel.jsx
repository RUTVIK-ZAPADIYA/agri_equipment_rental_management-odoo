import { useState } from 'react';
import { ChartColumn, Download, Table2 } from 'lucide-react';
import { ErrorState, Loading, Panel } from './common';
import { SimpleTable } from './table/DataTable';
import { exportColumns } from './table/columns';
import { Button } from './ui/button';
import { Tip } from './ui/menu';
import { downloadCsv } from '../utils/csv';
/** A chart with its numbers one click away, as a table or a CSV file. */
export function ChartPanel({
  title,
  description,
  actions,
  rows,
  columns,
  file,
  error,
  retry,
  empty,
  className,
  summary,
  loading,
  children,
}) {
  const [table, setTable] = useState(false);
  return (
    <Panel
      title={title}
      description={description}
      className={className}
      actions={
        <div className="panel-tools">
          {actions}
          <Tip label={table ? 'Show chart' : 'Show table'}>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={table ? 'Show chart' : 'Show table'}
              disabled={!rows?.length}
              onClick={() => setTable(!table)}
            >
              {table ? <ChartColumn size={16} /> : <Table2 size={16} />}
            </Button>
          </Tip>
          <Tip label="Export to CSV">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Export ${title} to CSV`}
              disabled={!rows?.length}
              onClick={() => downloadCsv(rows, exportColumns(columns), file)}
            >
              <Download size={16} />
            </Button>
          </Tip>
        </div>
      }
    >
      {error ? (
        <ErrorState message={error} retry={retry} />
      ) : !rows ? (
        <Loading rows={5} />
      ) : (
        <div className={`refreshable ${loading ? 'stale' : ''}`}>
          {summary}
          {!rows.length ? (
            empty
          ) : table ? (
            <SimpleTable columns={columns} rows={rows} />
          ) : (
            children
          )}
        </div>
      )}
    </Panel>
  );
}
