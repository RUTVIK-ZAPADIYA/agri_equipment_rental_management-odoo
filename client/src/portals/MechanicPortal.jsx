import { MechanicLayout } from '../layouts/MechanicLayout';
import { MechanicDashboard } from '../pages/MechanicDashboard';
import { WorkspaceRoutes } from '../routes/WorkspaceRoutes';
export default function MechanicPortal() {
  return (
    <WorkspaceRoutes
      layout={MechanicLayout}
      dashboard={MechanicDashboard}
      home="/dashboard"
    />
  );
}
