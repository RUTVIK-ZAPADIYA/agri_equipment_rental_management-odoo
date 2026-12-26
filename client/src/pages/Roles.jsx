import { Check, Minus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { can, roles } from '../../../server/src/config/permissions.js';
import { PageHeader } from '../components/common';
import { Button } from '../components/ui/button';
import { useAuth } from '../store/auth';
// Read straight from the server's permission file, so this table cannot drift from what is enforced.
const abilities = [
  ['Workspace', [['dashboard:read', 'See the business overview']]],
  [
    'Master data',
    [
      ['farmers:read', 'View farmers and bookings'],
      ['farmers:write', 'Add and edit farmers, create and confirm bookings'],
      ['villages:write', 'Add and edit villages'],
      ['fields:write', 'Add and edit fields'],
      ['equipment:read', 'View equipment'],
      ['equipment:write', 'Add and edit equipment'],
      ['rental-services:write', 'Edit rental services'],
      ['rates:write', 'Change prices, discounts and negotiated rates'],
    ],
  ],
  [
    'Operations',
    [
      ['dispatch:write', 'Allocate machines and operators, manage employees'],
      ['jobs:work', 'Start and complete field jobs'],
      ['maintenance:work', 'Carry out maintenance'],
      ['stock:write', 'Record diesel and spare parts'],
    ],
  ],
  [
    'Money',
    [
      ['billing:write', 'Collect payments, handle tools and deposits'],
      ['accounts:write', 'Payroll, expenses, reports and analytics'],
    ],
  ],
  [
    'Administration',
    [
      ['users:read', 'View team members'],
      ['users:write', 'Add, edit and deactivate team members'],
    ],
  ],
];
export function Roles() {
  const mine = useAuth((s) => s.user.role);
  return (
    <>
      <PageHeader
        title="Roles & permissions"
        description="What each role can do. Roles are fixed; choose one for each team member."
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
            {abilities.map(([group, list]) => (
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
