import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { modules } from '../modules/config';
import { api } from '../services/api';
import { useAuth } from '../store/auth';
import { useToasts } from '../store/toasts';
import { acres, errorMessage } from '../utils/format';
import { ConfirmDialog } from './ConfirmDialog';
import { Panel } from './common';
import { ResourceForm } from './ResourceForm';
import { SimpleTable } from './table/DataTable';
import { col } from './table/columns';
import { Button } from './ui/button';
const config = {
  ...modules.fields,
  // The farmer is the one whose page this is.
  fields: modules.fields.fields.filter((f) => f.key !== 'farmer'),
};
/** The land of one farmer: a booking says which of these fields it is for. */
export function FarmerFields({ farmer, rows, onChange }) {
  const can = useAuth((s) => s.can);
  const toast = useToasts((s) => s.add);
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const canWrite = can('fields:write');
  const add = canWrite && (
    <Button size="sm" onClick={() => setEditing({})}>
      <Plus size={15} />
      Add field
    </Button>
  );
  const total = rows.reduce((sum, f) => sum + (f.areaAcres || 0), 0);
  return (
    <Panel
      title="Fields"
      description={rows.length ? `${acres(total)} in total` : undefined}
      actions={rows.length > 0 && add}
      flush
    >
      <SimpleTable
        rows={rows}
        onOpen={canWrite ? setEditing : undefined}
        columns={[
          col('identifier', 'Field'),
          col('village.name', 'Village'),
          col('areaAcres', 'Area', 'acres'),
          col('crop', 'Crop'),
          col('location', 'Location'),
          ...(canWrite || can('records:delete')
            ? [
                col('actions', '', null, {
                  value: () => '',
                  align: 'right',
                  render: (f) => (
                    <span className="row-actions">
                      {canWrite && (
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Edit ${f.identifier}`}
                          onClick={() => setEditing(f)}
                        >
                          <Pencil size={15} />
                        </button>
                      )}
                      {can('records:delete') && (
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Remove ${f.identifier}`}
                          onClick={() => setRemoving(f)}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </span>
                  ),
                }),
              ]
            : []),
        ]}
        empty={{
          title: 'No fields yet',
          description: 'Add the land this farmer books work for.',
          action: add,
        }}
      />
      {editing && (
        <ResourceForm
          resource="fields"
          config={config}
          record={editing._id ? editing : null}
          preset={{ village: farmer.village }}
          fixed={{ farmer: farmer._id }}
          onClose={() => setEditing(null)}
          onSaved={onChange}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={`Remove ${removing.identifier}?`}
          description="It can no longer be chosen for new bookings. Earlier work keeps it."
          confirm="Remove"
          destructive
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            try {
              await api.delete('/fields/' + removing._id);
              toast(`${removing.identifier} removed.`);
              onChange();
            } catch (err) {
              toast(errorMessage(err), 'error');
              throw err;
            }
          }}
        />
      )}
    </Panel>
  );
}
