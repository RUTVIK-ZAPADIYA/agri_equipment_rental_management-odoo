import { StaffLayout } from '../layouts/StaffLayout';
import { StaffDashboard } from '../pages/StaffDashboard';
import { WorkspaceRoutes } from '../routes/WorkspaceRoutes';
export default function StaffPortal() {
  return (
    <WorkspaceRoutes
      layout={StaffLayout}
      dashboard={StaffDashboard}
      home="/dashboard"
    />
  );
}
