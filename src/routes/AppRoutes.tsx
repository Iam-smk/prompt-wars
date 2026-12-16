import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from '@/components/shared/ProtectedRoute';
import { LandingLoginPage } from '@/pages/public/LandingLoginPage';
import { PublicLeaderboardPage } from '@/pages/public/PublicLeaderboardPage';
import { TeamDashboardPage } from '@/pages/team/TeamDashboardPage';
import { SubmitConversationsPage } from '@/pages/team/SubmitConversationsPage';
import { MySubmissionsPage } from '@/pages/team/MySubmissionsPage';
import { TeamProfilePage } from '@/pages/team/TeamProfilePage';
import { AdminDashboardPage } from '@/pages/admin/AdminDashboardPage';
import { TeamManagementPage } from '@/pages/admin/TeamManagementPage';
import { RoundManagementPage } from '@/pages/admin/RoundManagementPage';
import { SubmissionManagementPage } from '@/pages/admin/SubmissionManagementPage';
import { TeamConversationViewerPage } from '@/pages/admin/TeamConversationViewerPage';
import { EvaluationPage } from '@/pages/admin/EvaluationPage';
import { AllMembersScorePage } from '@/pages/admin/AllMembersScorePage';
import { AdminLeaderboardPage } from '@/pages/admin/AdminLeaderboardPage';
import { ReportsExportPage } from '@/pages/admin/ReportsExportPage';
import { AdminSettingsPage } from '@/pages/admin/AdminSettingsPage';

export function AppRoutes() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/" element={<LandingLoginPage />} />
      <Route path="/login" element={<LandingLoginPage />} />
      <Route path="/leaderboard" element={<PublicLeaderboardPage />} />

      {/* Team Protected Routes */}
      <Route
        path="/team"
        element={
          <ProtectedRoute requiredRole="team">
            <TeamDashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/team/submit"
        element={
          <ProtectedRoute requiredRole="team">
            <SubmitConversationsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/team/submissions"
        element={
          <ProtectedRoute requiredRole="team">
            <MySubmissionsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/team/profile"
        element={
          <ProtectedRoute requiredRole="team">
            <TeamProfilePage />
          </ProtectedRoute>
        }
      />

      {/* Admin Protected Routes */}
      <Route
        path="/admin"
        element={
          <ProtectedRoute requiredRole="admin">
            <AdminDashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/teams"
        element={
          <ProtectedRoute requiredRole="admin">
            <TeamManagementPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/rounds"
        element={
          <ProtectedRoute requiredRole="admin">
            <RoundManagementPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/submissions"
        element={
          <ProtectedRoute requiredRole="admin">
            <SubmissionManagementPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/viewer"
        element={
          <ProtectedRoute requiredRole="admin">
            <TeamConversationViewerPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/evaluate"
        element={
          <ProtectedRoute requiredRole="admin">
            <EvaluationPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/scores"
        element={
          <ProtectedRoute requiredRole="admin">
            <AllMembersScorePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/leaderboard"
        element={
          <ProtectedRoute requiredRole="admin">
            <AdminLeaderboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/reports"
        element={
          <ProtectedRoute requiredRole="admin">
            <ReportsExportPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/settings"
        element={
          <ProtectedRoute requiredRole="admin">
            <AdminSettingsPage />
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
