import { Check, Minus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { can, catalog, roles } from '../../../server/src/config/permissions.js';
import { PageHeader } from '../components/common';
import { Button } from '../components/ui/button';
import { useAuth } from '../store/auth';
// Read straight from the server's permission file, so this table cannot drift from what is enforced.
export function Roles() {
  const mine = useAuth((s) => s.user.role);
  return (
    <>
      <PageHeader
        title="Roles & permissions"
        description="What each role starts with. Open a team member to add or withdraw permissions for one person."
      >
        <Button variant="outline" asChild>
          <Link to="/users">Manage team members</Link>
        </Button>
      </PageHeader>
      <section className="panel">
        <div
          className="table-scroll matrix"
          tabIndex={0}
          role="group"
          aria-label="Permissions by role, scrollable"
        >
          <table>
            <thead>
              <tr>
                <th>Permission</th>
                {roles.map((r) => (
                  <th key={r} scope="col">
                    {r}
                    {r === mine && <small> (you)</small>}
                  </th>
                ))}
              </tr>
            </thead>
            {catalog.map(([group, list]) => (
              <tbody key={group}>
                <tr className="matrix-group">
                  <th colSpan={roles.length + 1} scope="rowgroup">
                    {group}
                  </th>
                </tr>
                {list.map(([permission, label]) => (
                  <tr key={permission}>
                    <th scope="row">{label}</th>
                    {roles.map((r) => (
                      <td key={r} data-label={r}>
                        {can(r, permission) ? (
                          <Check
                            size={17}
                            className="yes"
                            aria-label="Allowed"
                          />
                        ) : (
                          <Minus
                            size={15}
                            className="no"
                            aria-label="Not allowed"
                          />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </section>
    </>
  );
}
