import { modules } from '../modules/config';
import { titleOf } from '../modules/record';
import { api } from '../services/api';
import { useToasts } from '../store/toasts';
import { errorMessage } from '../utils/format';
import { ConfirmDialog } from './ConfirmDialog';
/** Asks first, then takes a record out of the active lists. */
export function Deactivate({ resource, record, onClose, onDone }) {
  const toast = useToasts((s) => s.add);
  const name = titleOf(record);
  return (
    <ConfirmDialog
      title={`Deactivate ${modules[resource].singular}?`}
      description={`${name} will leave the active lists. Its history is kept. Records still in use cannot be deactivated.`}
      confirm="Deactivate"
      destructive
      onClose={onClose}
      onConfirm={async () => {
        try {
          await api.delete(`/${resource}/${record._id}`);
          toast(`${name} deactivated.`);
          onDone();
        } catch (err) {
          toast(errorMessage(err), 'error');
          throw err;
        }
      }}
    />
  );
}
