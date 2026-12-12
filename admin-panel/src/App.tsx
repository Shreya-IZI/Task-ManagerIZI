import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, ProtectedRoute } from '@/lib/auth';
import { ThemeProvider } from '@/lib/theme';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { AdminLoginPage } from '@/pages/AdminLoginPage';
import { AdminDashboardPage } from '@/pages/admin/AdminDashboardPage';
import { UsersManagementPage } from '@/pages/admin/UsersManagementPage';
import {
  AdminProjectsPage,
  AdminTaskAssignmentPage,
} from '@/pages/admin/AdminProjectsTasksPage';
import { ProofReviewQueuePage } from '@/pages/admin/ProofReviewQueuePage';
import { DailySodEodPage } from '@/pages/admin/DailySodEodPage';
import { TeamWorkloadPage } from '@/pages/admin/TeamWorkloadPage';
import { AnnouncementsPage } from '@/pages/admin/AnnouncementsPage';
import { RdEngineeringPage } from '@/pages/admin/RdEngineeringPage';
import { TeamSummaryDisciplinePage } from '@/pages/admin/TeamSummaryDisciplinePage';
import { ProjectDetailPage } from '@/pages/admin/ProjectDetailView';
import { TaskDetailPage } from '@/pages/admin/TaskDetailView';
import { ReportsAnalyticsPage } from '@/pages/admin/ReportsAnalyticsPage';
import {
  AuditLogsPage,
  SystemConfigPage,
} from '@/pages/admin/AuditLogsAndSettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

export default function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<AdminLoginPage />} />

              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'TEAM_LEAD']}>
                    <AdminLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<AdminDashboardPage />} />
                <Route
                  path="users"
                  element={
                    <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'TEAM_LEAD']}>
                      <UsersManagementPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="projects" element={<AdminProjectsPage />} />
                <Route path="projects/:id" element={<ProjectDetailPage />} />
                <Route path="engineering" element={<RdEngineeringPage />} />
                <Route path="tasks" element={<AdminTaskAssignmentPage />} />
                <Route path="tasks/:id" element={<TaskDetailPage />} />
                <Route path="daily-updates" element={<DailySodEodPage />} />
                <Route path="team-summary" element={<TeamSummaryDisciplinePage />} />
                <Route path="workload" element={<TeamWorkloadPage />} />
                <Route path="announcements" element={<AnnouncementsPage />} />
                <Route path="proof-reviews" element={<ProofReviewQueuePage />} />
                <Route path="reports" element={<ReportsAnalyticsPage />} />
                <Route
                  path="audit-logs"
                  element={
                    <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN']}>
                      <AuditLogsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="settings"
                  element={
                    <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
                      <SystemConfigPage />
                    </ProtectedRoute>
                  }
                />
              </Route>

              <Route
                element={
                  <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'TEAM_LEAD']}>
                    <AdminLayout />
                  </ProtectedRoute>
                }
              >
                <Route path="/projects/:id" element={<ProjectDetailPage />} />
                <Route path="/tasks/:id" element={<TaskDetailPage />} />
              </Route>

              <Route path="/" element={<Navigate to="/admin" replace />} />
              <Route path="*" element={<Navigate to="/admin" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
