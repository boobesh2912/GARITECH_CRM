import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AppShell } from '@/components/layout/AppShell'
import { PageLoader } from '@/components/ui/Spinner'
import { ToastProvider } from '@/components/ui/Toast'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { PublicOnly, RequireActive, RequirePermission } from '@/features/auth/guards'
import { LoginPage } from '@/features/auth/LoginPage'
import { env } from '@/lib/env'
import { SetupRequired } from './SetupRequired'
import { ErrorBoundary } from './ErrorBoundary'
import { NotFound } from './NotFound'

const RegisterPage = lazy(() => import('@/features/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })))
const ForgotPasswordPage = lazy(() => import('@/features/auth/PasswordPages').then((m) => ({ default: m.ForgotPasswordPage })))
const ResetPasswordPage = lazy(() => import('@/features/auth/PasswordPages').then((m) => ({ default: m.ResetPasswordPage })))
const PendingPage = lazy(() => import('@/features/auth/PendingPage').then((m) => ({ default: m.PendingPage })))
const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const LeadsPage = lazy(() => import('@/features/leads/LeadsPage').then((m) => ({ default: m.LeadsPage })))
const LeadDetailPage = lazy(() => import('@/features/leads/LeadDetailPage').then((m) => ({ default: m.LeadDetailPage })))
const LeadFormPage = lazy(() => import('@/features/leads/LeadFormPage').then((m) => ({ default: m.LeadFormPage })))
const ImportLeadsPage = lazy(() => import('@/features/leads/ImportLeadsPage').then((m) => ({ default: m.ImportLeadsPage })))
const LinkedInProspectPage = lazy(() => import('@/features/leads/LinkedInProspectPage').then((m) => ({ default: m.LinkedInProspectPage })))
const QueuePage = lazy(() => import('@/features/calls/QueuePage').then((m) => ({ default: m.QueuePage })))
const CallsPage = lazy(() => import('@/features/calls/CallsPage').then((m) => ({ default: m.CallsPage })))
const FollowUpsPage = lazy(() => import('@/features/follow-ups/FollowUpsPage').then((m) => ({ default: m.FollowUpsPage })))
const TasksPage = lazy(() => import('@/features/tasks/TasksPage').then((m) => ({ default: m.TasksPage })))
const TaskDetailPage = lazy(() => import('@/features/tasks/TaskDetailPage').then((m) => ({ default: m.TaskDetailPage })))
const PeoplePage = lazy(() => import('@/features/employees/PeoplePage').then((m) => ({ default: m.PeoplePage })))
const EmployeeProfilePage = lazy(() => import('@/features/employees/EmployeeProfilePage').then((m) => ({ default: m.EmployeeProfilePage })))
const MyProfilePage = lazy(() => import('@/features/employees/MyProfilePage').then((m) => ({ default: m.MyProfilePage })))
const PerformancePage = lazy(() => import('@/features/reports/PerformancePage').then((m) => ({ default: m.PerformancePage })))
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const RadarPage = lazy(() => import('@/features/radar/RadarPage').then((m) => ({ default: m.RadarPage })))
const InvoicesPage = lazy(() => import('@/features/invoices/InvoicesPage').then((m) => ({ default: m.InvoicesPage })))
const InvoiceFormPage = lazy(() => import('@/features/invoices/InvoiceFormPage').then((m) => ({ default: m.InvoiceFormPage })))
const InvoiceDetailPage = lazy(() => import('@/features/invoices/InvoiceDetailPage').then((m) => ({ default: m.InvoiceDetailPage })))
const PrintPage = lazy(() => import('@/features/invoices/PrintPage').then((m) => ({ default: m.PrintPage })))
const FuelPage = lazy(() => import('@/features/fuel/FuelPage').then((m) => ({ default: m.FuelPage })))
const MoneyPage = lazy(() => import('@/features/money/MoneyPage').then((m) => ({ default: m.MoneyPage })))
const InboxPage = lazy(() => import('@/features/team/InboxPage').then((m) => ({ default: m.InboxPage })))
const TeamActivityPage = lazy(() => import('@/features/team/TeamActivityPage').then((m) => ({ default: m.TeamActivityPage })))
const AttendancePage = lazy(() => import('@/features/attendance/AttendancePage').then((m) => ({ default: m.AttendancePage })))
const NotificationsPage = lazy(() => import('@/features/notifications/NotificationsPage').then((m) => ({ default: m.NotificationsPage })))

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true },
    mutations: { retry: 0 },
  },
})

const S = ({ children }: { children: ReactNode }) => <Suspense fallback={<PageLoader />}>{children}</Suspense>

export function App() {
  if (!env.isConfigured) return <SetupRequired />
  return (
    <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <S>
              <Routes>
                <Route element={<PublicOnly />}>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />
                  <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                </Route>
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/pending" element={<PendingPage />} />
                <Route element={<RequireActive />}>
                  <Route path="invoices/:id/print" element={<S><RequirePermission permission="invoices.manage"><PrintPage /></RequirePermission></S>} />
                  <Route element={<AppShell />}>
                    <Route index element={<S><DashboardPage /></S>} />
                    <Route path="leads" element={<S><RequirePermission permission="leads.view"><LeadsPage /></RequirePermission></S>} />
                    <Route path="leads/new" element={<S><RequirePermission permission="leads.create"><LeadFormPage /></RequirePermission></S>} />
                    <Route path="leads/import" element={<S><RequirePermission permission="leads.import"><ImportLeadsPage /></RequirePermission></S>} />
                    <Route path="leads/:id" element={<S><RequirePermission permission="leads.view"><LeadDetailPage /></RequirePermission></S>} />
                    <Route path="leads/:id/edit" element={<S><RequirePermission permission={['leads.edit', 'leads.edit_all']}><LeadFormPage /></RequirePermission></S>} />
                    <Route path="linkedin" element={<S><RequirePermission permission="leads.view"><LeadsPage channel="linkedin" /></RequirePermission></S>} />
                    <Route path="linkedin/new" element={<S><RequirePermission permission="leads.create"><LinkedInProspectPage /></RequirePermission></S>} />
                    <Route path="queue" element={<S><RequirePermission permission="calls.log"><QueuePage /></RequirePermission></S>} />
                    <Route path="calls" element={<S><RequirePermission permission="leads.view"><CallsPage /></RequirePermission></S>} />
                    <Route path="follow-ups" element={<S><RequirePermission permission="leads.view"><FollowUpsPage /></RequirePermission></S>} />
                    <Route path="tasks" element={<S><TasksPage /></S>} />
                    <Route path="tasks/:id" element={<S><TaskDetailPage /></S>} />
                    <Route path="people" element={<S><RequirePermission permission={['employees.view', 'employees.manage', 'invitations.manage']}><PeoplePage /></RequirePermission></S>} />
                    <Route path="people/:id" element={<S><RequirePermission permission={['employees.view', 'employees.manage']}><EmployeeProfilePage /></RequirePermission></S>} />
                    <Route path="me" element={<S><MyProfilePage /></S>} />
                    <Route path="reports" element={<S><RequirePermission permission="reports.view"><PerformancePage /></RequirePermission></S>} />
                    <Route path="settings" element={<S><RequirePermission permission={['settings.manage', 'audit.view']}><SettingsPage /></RequirePermission></S>} />
                    <Route path="radar" element={<S><RequirePermission permission="radar.view"><RadarPage /></RequirePermission></S>} />
                    <Route path="invoices" element={<S><RequirePermission permission="invoices.manage"><InvoicesPage /></RequirePermission></S>} />
                    <Route path="invoices/new" element={<S><RequirePermission permission="invoices.manage"><InvoiceFormPage /></RequirePermission></S>} />
                    <Route path="invoices/:id" element={<S><RequirePermission permission="invoices.manage"><InvoiceDetailPage /></RequirePermission></S>} />
                    <Route path="invoices/:id/edit" element={<S><RequirePermission permission="invoices.manage"><InvoiceFormPage /></RequirePermission></S>} />
                    <Route path="fuel" element={<S><FuelPage /></S>} />
                    <Route path="money" element={<S><RequirePermission permission="finance.view"><MoneyPage /></RequirePermission></S>} />
                    <Route path="inbox" element={<S><RequirePermission permission="leads.edit_all"><InboxPage /></RequirePermission></S>} />
                    <Route path="team-activity" element={<S><RequirePermission permission="reports.view"><TeamActivityPage /></RequirePermission></S>} />
                    <Route path="attendance" element={<S><AttendancePage /></S>} />
                    <Route path="notifications" element={<S><NotificationsPage /></S>} />
                    <Route path="*" element={<NotFound />} />
                  </Route>
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </S>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
    </ErrorBoundary>
  )
}
