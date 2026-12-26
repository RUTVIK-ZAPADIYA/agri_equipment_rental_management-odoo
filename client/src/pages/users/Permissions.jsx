import { useState } from 'react';
import {
  catalog,
  effective,
  ownerGrantOnly,
  permissions as defaults,
  requires,
} from '../../../../server/src/config/permissions.js';
import { Sheet } from '../../components/ui/sheet';
import { Button } from '../../components/ui/button';
import { api } from '../../services/api';
import { useAuth } from '../../store/auth';
import { useToasts } from '../../store/toasts';
import { errorMessage } from '../../utils/format';
const names = new Map(catalog.flatMap(([, list]) => list));
/** Turns ticked boxes into the differences from the role that the API stores. */
export function differences(role, chosen) {
  return {
    grants: [...chosen].filter((p) => !defaults[role].includes(p)),
    revokes: defaults[role].filter((p) => !chosen.has(p)),
  };
}
export function Permissions({ user, onClose, onSaved }) {
  const can = useAuth((s) => s.can);
  const owner = useAuth((s) => s.user.role === 'Owner');
  const toast = useToasts((s) => s.add);
  const [chosen, setChosen] = useState(() => new Set(effective(user)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const role = defaults[user.role];
  function toggle(permission) {
    setChosen((old) => {
      const next = new Set(old);
      if (next.has(permission)) {
        next.delete(permission);
        // Whatever builds on this permission goes with it.
        let more = true;
        while (more) {
          more = [...next].find((p) => requires[p] && !next.has(requires[p]));
          if (more) next.delete(more);
        }
      } else for (let p = permission; p; p = requires[p]) next.add(p);
      return next;
    });
  }
  async function save() {
    setBusy(true);
    setError('');
    try {
      await api.put(
        `/users/${user._id}/permissions`,
        differences(user.role, chosen),
      );
      toast(`Permissions updated for ${user.name}.`);
      onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }
  return (
    <Sheet
      title={`Permissions for ${user.name}`}
      description={`Starts from the ${user.role} role. Changes apply to the next action this person takes.`}
      onClose={onClose}
      footer={
        <>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => setChosen(new Set(effective({ role: user.role })))}
          >
            Reset to role
          </Button>
          <Button disabled={busy} onClick={save}>
            {busy ? 'Saving…' : 'Save permissions'}
          </Button>
        </>
      }
    >
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {catalog.map(([group, list]) => (
        <fieldset className="permission-group" key={group}>
          <legend>{group}</legend>
          {list.map(([permission, label]) => {
            const on = chosen.has(permission);
            const usual = role.includes(permission);
            const locked =
              !owner &&
              (ownerGrantOnly.includes(permission) || !can(permission));
            return (
              <label key={permission}>
                <input
                  type="checkbox"
                  checked={on}
                  disabled={locked}
                  onChange={() => toggle(permission)}
                />
                <span>
                  {label}
                  {requires[permission] && (
                    <small>Needs: {names.get(requires[permission])}</small>
                  )}
                </span>
                {on !== usual && <em>{on ? 'Added' : 'Withdrawn'}</em>}
              </label>
            );
          })}
        </fieldset>
      ))}
    </Sheet>
  );
}
