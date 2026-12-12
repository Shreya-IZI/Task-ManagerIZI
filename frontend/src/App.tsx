import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, ProtectedRoute } from '@/lib/auth';
import { ThemeProvider } from '@/lib/theme';
import { DeveloperLayout } from '@/components/layout/DeveloperLayout';
import { AdminLayout } from '@/components/layout/AdminLayout';
import {
  AcceptInvitationPage,
  ForgotPasswordPage,
  LoginPage,
  ResetPasswordPage,
} from '@/pages/auth/AuthPages';
import { DeveloperDashboardPage } from '@/pages/developer/DeveloperDashboardPage';
import { TasksPage } from '@/pages/developer/TasksPage';
import { TaskDetailPage } from '@/pages/developer/TaskDetailPage';
import { ProjectDetailPage, ProjectsPage } from '@/pages/developer/ProjectsPage';
import { WorkLogsPage } from '@/pages/developer/WorkLogsPage';
import { HelpRequestsInboxPage } from '@/pages/developer/HelpRequestsInboxPage';
import { RdEngineeringPage } from '@/pages/developer/RdEngineeringPage';
import { IdeasPage } from '@/pages/developer/IdeasPage';
import {
  GitHubActivityPage,
  NotificationsPage,
  ProfileSettingsPage,
} from '@/pages/developer/SecondaryDevPages';
import { AdminDashboardPage } from '@/pages/admin/AdminDashboardPage';
import { UsersManagementPage } from '@/pages/admin/UsersManagementPage';
import {
  AdminProjectsPage,
  AdminTaskAssignmentPage,
} from '@/pages/admin/AdminProjectsTasksPage';
import { ProofReviewQueuePage } from '@/pages/admin/ProofReviewQueuePage';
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
              {/* Public Authentication Routes */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/accept-invitation" element={<AcceptInvitationPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />

              {/* Developer Workspace */}
              <Route
                element={
                  <ProtectedRoute>
                    <DeveloperLayout />
                  </ProtectedRoute>
                }
              >
                <Route path="/dashboard" element={<DeveloperDashboardPage />} />
                <Route path="/tasks" element={<TasksPage scope="mine" />} />
                <Route path="/tasks/:id" element={<TaskDetailPage />} />
                <Route path="/projects" element={<ProjectsPage />} />
                <Route path="/projects/:id" element={<ProjectDetailPage />} />
                <Route path="/rd-engineering" element={<RdEngineeringPage />} />
                <Route path="/work-logs" element={<WorkLogsPage />} />
                <Route path="/help-requests" element={<HelpRequestsInboxPage />} />
                <Route
                  path="/proof-reviews"
                  element={
                    <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'TEAM_LEAD']}>
                      <ProofReviewQueuePage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/github-activity" element={<GitHubActivityPage />} />
                <Route path="/ideas" element={<IdeasPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/settings" element={<ProfileSettingsPage />} />
              </Route>

              {/* Separate Protected Admin Control Plane */}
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
                <Route path="tasks" element={<AdminTaskAssignmentPage />} />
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

              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
