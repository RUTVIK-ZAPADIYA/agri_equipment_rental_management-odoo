import { OwnerLayout } from '../layouts/OwnerLayout';
import { Dashboard } from '../pages/Dashboard';
import { WorkspaceRoutes } from '../routes/WorkspaceRoutes';
export default function OwnerPortal() {
  return (
    <WorkspaceRoutes layout={OwnerLayout} dashboard={Dashboard} home="/" />
  );
}
