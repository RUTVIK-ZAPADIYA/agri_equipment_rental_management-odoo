import { ManagerLayout } from '../layouts/ManagerLayout';
import { ManagerDashboard } from '../pages/ManagerDashboard';
import { WorkspaceRoutes } from '../routes/WorkspaceRoutes';
export default function ManagerPortal() {
  return (
    <WorkspaceRoutes
      layout={ManagerLayout}
      dashboard={ManagerDashboard}
      home="/dashboard"
    />
  );
}
