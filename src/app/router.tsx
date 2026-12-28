import * as React from 'react'
import { createBrowserRouter, Navigate } from 'react-router-dom'
import { OrganizationLayout } from '@/shared/components/layout/organization-layout'
import { PlatformLayout } from '@/shared/components/layout/platform-layout'
import { useAuth } from '@/features/auth/context/auth-provider'
import { usePermissions } from '@/features/auth/hooks/use-permissions'
import {
  RequireAuth,
  RedirectIfAuthenticated,
  RequirePermission,
  RequirePlanFeature,
  RequirePlatform,
  RequireOrganization,
  RequireNoOrganization,
  RequirePasswordChange,
  RequireActiveSubscription,
} from '@/features/auth/components/route-guards'
import type { PlanFeatureKey } from '@/features/administration/lib/plan-features'
import { LandingPage } from '@/features/landing/pages/landing-page'
import { TermsPage } from '@/features/landing/pages/terms-page'
import { PrivacyPage } from '@/features/landing/pages/privacy-page'
import { PricingPage } from '@/features/landing/pages/pricing-page'
import { NotFoundPage } from '@/features/landing/pages/not-found-page'
import { FeaturesPage } from '@/features/landing/pages/features-page'
import { BlogPage } from '@/features/blog/pages/blog-page'
import { BlogPostPage } from '@/features/blog/pages/blog-post-page'
import { LawFirmManagementSoftwarePage } from '@/features/landing/pages/law-firm-management-software-page'
import { LegalCaseManagementSoftwarePage } from '@/features/landing/pages/legal-case-management-software-page'
import { LawFirmBillingSoftwarePage } from '@/features/landing/pages/law-firm-billing-software-page'
import { TrustAccountingSoftwarePage } from '@/features/landing/pages/trust-accounting-software-page'
import { ClioAlternativePage } from '@/features/landing/pages/clio-alternative-page'
import { SecurityPage } from '@/features/landing/pages/security-page'
import { SubscribePage } from '@/features/landing/pages/subscribe-page'
import { TemplatePage, TemplatesPage } from '@/features/landing/pages/template-pages'
import { LoginPage } from '@/features/auth/pages/login-page'
import { RegisterPage } from '@/features/auth/pages/register-page'
import { AuthCallbackPage } from '@/features/auth/pages/auth-callback-page'
import { ForgotPasswordPage } from '@/features/auth/pages/forgot-password-page'
import { ResetPasswordPage } from '@/features/auth/pages/reset-password-page'
import { ChangePasswordPage } from '@/features/auth/pages/change-password-page'
import { AcceptInvitePage } from '@/features/auth/pages/accept-invite-page'
import { OnboardingPage } from '@/features/onboarding/pages/onboarding-page'
import { BillingCallbackPage } from '@/features/subscription-billing/pages/billing-callback-page'
import { ExpiredSubscriptionPage } from '@/features/subscription-billing/pages/expired-subscription-page'

// Organization (law firm) workspace
import { DashboardPage } from '@/features/dashboard/pages/dashboard-page'
import { AdministrationPage } from '@/features/administration/pages/administration-page'
import { SettingsPage } from '@/features/settings/pages/settings-page'
import { BillingPage } from '@/features/billing/pages/billing-page'
import { ReportsPage } from '@/features/reports/pages/reports-page'
import { MyReportPage } from '@/features/reports/pages/my-report-page'
import { ClientsPage } from '@/features/clients/pages/clients-page'
import { ClientDetailPage } from '@/features/clients/pages/client-detail-page'
import { NotificationsPage } from '@/features/notifications/pages/notifications-page'
import { MessagesPage } from '@/features/messaging/pages/messages-page'
import { AssistantPage } from '@/features/assistant/pages/assistant-page'
import { MattersPage } from '@/features/matters/pages/matters-page'
import { MatterDetailPage } from '@/features/matters/pages/matter-detail-page'
import { DocumentsPage } from '@/features/documents/pages/documents-page'
import { BulkImportPage } from '@/features/documents/pages/bulk-import-page'
import { DocumentBinPage } from '@/features/documents/pages/document-bin-page'
import { TemplatesPage as DocumentTemplatesPage } from '@/features/documents/pages/templates-page'
import { TemplateEditorPage } from '@/features/documents/pages/template-editor-page'
import { UseTemplatePage } from '@/features/documents/pages/use-template-page'
import { HrLayout } from '@/features/hr/components/hr-layout'
import { EmployeesPage } from '@/features/hr/pages/employees-page'
import { OnboardingPage as HrOnboardingPage } from '@/features/hr/pages/onboarding-page'
import { LeavePage } from '@/features/hr/pages/leave-page'
import { HrRequestsPage } from '@/features/hr/pages/hr-requests-page'
import { FundsPage } from '@/features/funds/pages/funds-page'
import { PayrollPage } from '@/features/payroll/pages/payroll-page'
import { MyPayslipsPage } from '@/features/payroll/pages/my-payslips-page'
import { ApprovalCentrePage } from '@/features/funds/pages/approval-centre-page'
import { RetirementsPage } from '@/features/funds/pages/retirements-page'
import { FundRequestPage } from '@/features/funds/pages/fund-request-page'
import { FundRequestFormPage } from '@/features/funds/pages/fund-request-form-page'
import { HrFinanceSettingsPage } from '@/features/hr/pages/hr-finance-settings-page'
import { TeamStructurePage } from '@/features/hr/pages/team-structure-page'
import { HrHome } from '@/features/hr/components/hr-workspace-entry'
import { InventoryPage } from '@/features/inventory/pages/inventory-page'
import { InventoryItemPage } from '@/features/inventory/pages/inventory-item-page'
import { InventoryItemFormPage } from '@/features/inventory/pages/inventory-item-form-page'
import { PowerPage } from '@/features/power/pages/power-page'
import { SurveysPage } from '@/features/surveys/pages/surveys-page'
import { AppraisalsPage } from '@/features/appraisals/pages/appraisals-page'
import { AppraisalPage } from '@/features/appraisals/pages/appraisal-page'
import { AppraisalCycleFormPage } from '@/features/appraisals/pages/appraisal-cycle-form-page'
import { AppraisalCyclePage } from '@/features/appraisals/pages/appraisal-cycle-page'
import { SurveyBuilderPage } from '@/features/surveys/pages/survey-builder-page'
import { SurveyPage } from '@/features/surveys/pages/survey-page'
import { PowerSourceFormPage } from '@/features/power/pages/power-source-form-page'
import { HrDocumentsPage } from '@/features/hr/pages/hr-documents-page'
import { CircularsPage } from '@/features/hr/pages/circulars-page'
import { CircularNewPage } from '@/features/hr/pages/circular-new-page'
import { CircularDetailPage } from '@/features/hr/pages/circular-detail-page'
import { HrReportsPage } from '@/features/hr/pages/hr-reports-page'
import { HearingsPage } from '@/features/hearings/pages/hearings-page'
import { AppointmentsPage } from '@/features/appointments/pages/appointments-page'
import { CalendarPage } from '@/features/calendar/pages/calendar-page'
import { TasksPage } from '@/features/tasks/pages/tasks-page'
import { TaskDetailPage } from '@/features/tasks/pages/task-detail-page'
import { StaffPage } from '@/features/staff/pages/staff-page'

// CloudTech platform console
import { PlatformDashboardPage } from '@/features/platform/pages/platform-dashboard-page'
import { OrganizationsPage } from '@/features/platform/pages/organizations-page'
import { SubscriptionRequestsPage } from '@/features/platform/pages/subscription-requests-page'
import { SubscriptionRequestPage } from '@/features/platform/pages/subscription-request-page'
import { SubscriptionsPage } from '@/features/platform/pages/subscriptions-page'
import { PlansPage } from '@/features/platform/pages/plans-page'
import { BillingPage as PlatformBillingPage } from '@/features/platform/pages/billing-page'
import { AnalyticsPage } from '@/features/platform/pages/analytics-page'
import { RevenueAnalyticsPage } from '@/features/platform/pages/revenue-analytics-page'
import { OrganizationUsersPage } from '@/features/platform/pages/organization-users-page'
import { OrganizationDetailPage } from '@/features/platform/pages/organization-detail-page'
import { GetStartedPage } from '@/features/auth/pages/get-started-page'
import { StaffAccessPage } from '@/features/platform/pages/staff-access-page'
import { AuditLogsPage } from '@/features/platform/pages/audit-logs-page'
import { ErrorLogsPage } from '@/features/platform/pages/error-logs-page'
import { PlatformUsersPage } from '@/features/platform/pages/platform-users-page'
import { PlatformSettingsPage } from '@/features/platform/pages/platform-settings-page'
import { SupportTicketsPage } from '@/features/platform/pages/support-tickets-page'
import { MessageFirmPage } from '@/features/platform/pages/message-firm-page'
import { PlatformConversationPage } from '@/features/platform/pages/conversation-page'
import { SupportInboxPage } from '@/features/support/pages/support-inbox-page'
import { SystemHealthPage } from '@/features/platform/pages/system-health-page'
import { GrowthOverviewPage } from '@/features/growth/pages/growth-overview-page'
import { PipelinePage } from '@/features/growth/pages/pipeline-page'
import { LeadDetailPage } from '@/features/growth/pages/lead-detail-page'
import { FirmsPage } from '@/features/growth/pages/firms-page'
import { FirmDetailPage } from '@/features/growth/pages/firm-detail-page'
import { FollowupsPage } from '@/features/growth/pages/followups-page'
import { GrowthSettingsPage } from '@/features/growth/pages/growth-settings-page'
import { KnowledgeBasePage } from '@/features/growth/pages/knowledge-base-page'
import { ConversationsPage } from '@/features/growth/pages/conversations-page'
import { DemosPage } from '@/features/growth/pages/demos-page'
import { CampaignsPage } from '@/features/growth/pages/campaigns-page'
import { CallsPage } from '@/features/growth/pages/calls-page'
import { SequencesPage } from '@/features/growth/pages/sequences-page'
import { TeamTasksPage } from '@/features/growth/pages/team-tasks-page'
import { ReportsPage as GrowthReportsPage } from '@/features/growth/pages/reports-page'
import { CampaignPage } from '@/features/growth/pages/campaign-page'
import { PartnersPage } from '@/features/growth/pages/partners-page'
import { ReferPage } from '@/features/growth/portal/refer-page'
import { JoinReferralPage } from '@/features/growth/portal/join-referral-page'
import { PartnerPage } from '@/features/growth/portal/partner-page'
import { PartnerJoinPage } from '@/features/growth/portal/join-page'
import { PartnerDetailPage } from '@/features/growth/pages/partner-detail-page'
import { UnsubscribePage } from '@/features/growth/pages/unsubscribe-page'
import { AssistantPage as GrowthAssistantPage } from '@/features/growth/pages/assistant-page'

const withPermission = (
  node: React.ReactNode,
  permission: Parameters<typeof RequirePermission>[0]['permission'],
  mode: 'all' | 'any' = 'all',
) => (
  <RequirePermission permission={permission} mode={mode}>
    {node}
  </RequirePermission>
)

const withPlanFeature = (node: React.ReactNode, feature: PlanFeatureKey) => (
  <RequirePlanFeature feature={feature}>{node}</RequirePlanFeature>
)

/**
 * Personal account settings (profile, password, theme, notifications,
 * sessions) apply to every signed-in user — platform staff included — so
 * this route sits outside both RequirePlatform and RequireOrganization
 * rather than living inside the firm workspace, which a pure platform admin
 * (no active org, not in Support Mode) never enters. It borrows whichever
 * shell fits: PlatformLayout renders fine standalone; OrganizationLayout
 * needs an active org to render its own children instead of a "no
 * workspace" state, which support mode / firm membership both provide.
 */
function SettingsLayout() {
  const { isPlatformAdmin, supportOrgId } = useAuth()
  return isPlatformAdmin && !supportOrgId ? <PlatformLayout /> : <OrganizationLayout />
}

/**
 * '/' has to resolve to *something* for every org member, but the practice
 * Dashboard (matters/hearings/billing KPIs) is meaningless for a pure HR
 * role — HR has its own dashboard at /hr. dashboard.view is what actually
 * gates this rather than a role-name check, so it also self-corrects for
 * any other role a firm configures the same way.
 */
/** Remembers (after render, not during it) that the HR landing happened, then goes. */
function LandOnHr({ orgId }: { orgId: string }) {
  React.useEffect(() => localStorage.setItem(`counsel.hr_door_landed.${orgId}`, '1'), [orgId])
  return <Navigate to="/hr" replace />
}

function WorkspaceHome() {
  const { has } = usePermissions()
  const { activeMembership, activeOrgId } = useAuth()
  // A firm that signed up through the HR door (/get-started, 0256): the
  // owner's first visit opens the HR workspace. Once per firm, per browser.
  if (activeMembership?.organization.signup_door === 'hr' && activeMembership.is_owner && activeOrgId && has('hr.view_reports')) {
    if (!localStorage.getItem(`counsel.hr_door_landed.${activeOrgId}`)) return <LandOnHr orgId={activeOrgId} />
  }
  if (has('dashboard.view')) return <DashboardPage />
  if (has('hr.view_reports')) return <Navigate to="/hr" replace />
  return <Navigate to="/notifications" replace />
}

export const router = createBrowserRouter([
  // Public marketing page; unauthenticated visitors to '/' land here.
  { path: '/welcome', element: <LandingPage /> },
  { path: '/terms', element: <TermsPage /> },
  { path: '/privacy', element: <PrivacyPage /> },
  // Public: unsubscribe link in Counsel Growth emails.
  { path: '/unsubscribe', element: <UnsubscribePage /> },
  // Public: referral partners (0232). Not indexed.
  { path: '/refer/:code', element: <ReferPage /> },
  { path: '/join/:code', element: <JoinReferralPage /> },
  { path: '/partner/:token', element: <PartnerPage /> },
  { path: '/partners/join', element: <PartnerJoinPage /> },
  // SEO content pages — public, indexable, no auth required.
  // Retired regional pages (Africa / country pages): Vercel 301s these to the
  // general page; this covers in-app navigation and the installed app.
  { path: '/legal-practice-management-software-nigeria', element: <Navigate to="/law-firm-management-software" replace /> },
  { path: '/legal-practice-management-software-africa', element: <Navigate to="/law-firm-management-software" replace /> },
  { path: '/features', element: <FeaturesPage /> },
  { path: '/pricing', element: <PricingPage /> },
  { path: '/blog', element: <BlogPage /> },
  { path: '/blog/:slug', element: <BlogPostPage /> },
  { path: '/law-firm-management-software', element: <LawFirmManagementSoftwarePage /> },
  { path: '/legal-case-management-software', element: <LegalCaseManagementSoftwarePage /> },
  { path: '/law-firm-billing-software', element: <LawFirmBillingSoftwarePage /> },
  { path: '/trust-accounting-software', element: <TrustAccountingSoftwarePage /> },
  { path: '/clio-alternative', element: <ClioAlternativePage /> },
  { path: '/security', element: <SecurityPage /> },
  { path: '/subscribe', element: <SubscribePage /> },
  { path: '/templates', element: <TemplatesPage /> },
  { path: '/templates/:slug', element: <TemplatePage /> },
  ...['nigeria', 'ghana', 'kenya', 'south-africa'].map((slug) => ({ path: `/law-firm-software-${slug}`, element: <Navigate to="/law-firm-management-software" replace /> })),
  // Workspace-branded login — temporary stand-in for {slug}.thecounsels.org
  // until wildcard subdomains are configured (see LoginPage's own comment).
  // Purely cosmetic: real auth + membership scoping is unchanged either way.
  // Free trial step 1: choose a door (practice or HR), then /auth/register (0256).
  { path: '/get-started', element: <RedirectIfAuthenticated><GetStartedPage /></RedirectIfAuthenticated> },
  { path: '/w/:slug', element: <RedirectIfAuthenticated><LoginPage /></RedirectIfAuthenticated> },
  {
    path: '/auth',
    children: [
      { index: true, element: <Navigate to="/auth/login" replace /> },
      { path: 'login', element: <RedirectIfAuthenticated><LoginPage /></RedirectIfAuthenticated> },
      { path: 'register', element: <RedirectIfAuthenticated><RegisterPage /></RedirectIfAuthenticated> },
      { path: 'callback', element: <AuthCallbackPage /> },
      { path: 'forgot-password', element: <ForgotPasswordPage /> },
      { path: 'reset-password', element: <ResetPasswordPage /> },
      { path: 'accept-invite', element: <AcceptInvitePage /> },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      // Forced stop between signing in with a temp password and the app — reachable
      // regardless of the must_change_password flag, unlike everything below it.
      { path: '/auth/change-password', element: <ChangePasswordPage /> },

      {
        element: <RequirePasswordChange />,
        children: [
          // Personal account settings — reachable by any authenticated user,
          // platform admin or firm member, regardless of org membership.
          {
            path: '/settings',
            element: <SettingsLayout />,
            children: [{ index: true, element: <SettingsPage /> }],
          },

          // Messages from The Counsel (0210) — outside the subscription gate on
          // purpose, so a firm whose trial has ended can still read and reply.
          {
            path: '/support',
            element: <SettingsLayout />,
            children: [{ index: true, element: <SupportInboxPage /> }, { path: ':id', element: <SupportInboxPage /> }],
          },

          // Self-service onboarding wizard — reachable only by an
          // authenticated user with no firm yet (see RequireNoOrganization).
          {
            path: '/onboarding',
            element: <RequireNoOrganization />,
            children: [{ index: true, element: <OnboardingPage /> }],
          },

          // Paystack's redirect target after checkout — deliberately outside
          // both RequireOrganization and RequireNoOrganization; whoever just
          // finished (or abandoned) checkout already has an org by this point.
          { path: '/subscription/callback', element: <BillingCallbackPage /> },
          { path: '/subscription/expired', element: <ExpiredSubscriptionPage /> },

          // ── CloudTech Platform console ──────────────────────────────
          {
            path: '/platform',
            element: <RequirePlatform />,
            children: [
              {
                element: <PlatformLayout />,
                children: [
                  { index: true, element: <PlatformDashboardPage /> },
                  { path: 'organizations', element: <OrganizationsPage /> },
                  { path: 'organizations/:id', element: <OrganizationDetailPage /> },
                  { path: 'organizations/:id/features', element: <OrganizationDetailPage /> },
                  { path: 'organizations/:id/message', element: <MessageFirmPage /> },
                  { path: 'organizations/:id/access', element: <StaffAccessPage /> },
                  { path: 'conversations/:id', element: <PlatformConversationPage /> },
                  { path: 'organization-users', element: <OrganizationUsersPage /> },
                  { path: 'subscriptions', element: <SubscriptionsPage /> },
                  { path: 'billing', element: <PlatformBillingPage /> },
                  { path: 'subscription-requests', element: <SubscriptionRequestsPage /> },
                  { path: 'subscription-requests/:id', element: <SubscriptionRequestPage /> },
                  { path: 'payments', element: <Navigate to="/platform/billing?tab=payments" replace /> },
                  { path: 'revenue', element: <RevenueAnalyticsPage /> },
                  { path: 'analytics', element: <AnalyticsPage /> },
                  { path: 'tickets', element: <SupportTicketsPage /> },
                  { path: 'audit', element: <AuditLogsPage /> },
                  { path: 'errors', element: <ErrorLogsPage /> },
                  { path: 'health', element: <SystemHealthPage /> },
                  { path: 'plans', element: <PlansPage /> },
                  { path: 'users', element: <PlatformUsersPage /> },
                  { path: 'settings', element: <PlatformSettingsPage /> },
                  // Counsel Growth AI (internal sales CRM) — platform staff only.
                  { path: 'growth', element: <GrowthOverviewPage /> },
                  { path: 'growth/pipeline', element: <PipelinePage /> },
                  { path: 'growth/leads/:id', element: <LeadDetailPage /> },
                  { path: 'growth/firms', element: <FirmsPage /> },
                  { path: 'growth/firms/:id', element: <FirmDetailPage /> },
                  { path: 'growth/followups', element: <FollowupsPage /> },
                  { path: 'growth/settings', element: <GrowthSettingsPage /> },
                  { path: 'growth/assistant', element: <GrowthAssistantPage /> },
                  { path: 'growth/knowledge', element: <KnowledgeBasePage /> },
                  { path: 'growth/conversations', element: <ConversationsPage /> },
                  { path: 'growth/demos', element: <DemosPage /> },
                  { path: 'tasks', element: <TeamTasksPage /> },
                  { path: 'growth/calls', element: <CallsPage /> },
                  { path: 'growth/sequences', element: <SequencesPage /> },
                  { path: 'growth/reports', element: <GrowthReportsPage /> },
                  { path: 'growth/campaigns', element: <CampaignsPage /> },
                  { path: 'growth/campaigns/:id', element: <CampaignPage /> },
                  { path: 'growth/partners', element: <PartnersPage /> },
                  { path: 'growth/partners/:id', element: <PartnerDetailPage /> },
                ],
              },
            ],
          },

          // ── Law-firm workspace ──────────────────────────────────────
          {
            path: '/',
            element: <RequireOrganization />,
            children: [
              {
                element: <RequireActiveSubscription />,
                children: [
                  {
                    element: <OrganizationLayout />,
                    children: [
                      { index: true, element: <WorkspaceHome /> },
                      { path: 'matters', element: withPermission(<MattersPage />, 'matters.view') },
                      { path: 'matters/:id', element: withPermission(<MatterDetailPage />, 'matters.view') },
                      { path: 'clients', element: withPermission(<ClientsPage />, 'clients.view') },
                      { path: 'clients/:id', element: withPermission(<ClientDetailPage />, 'clients.view') },
                      { path: 'documents', element: withPermission(<DocumentsPage />, 'documents.view') },
                      { path: 'documents/import', element: withPermission(<BulkImportPage />, 'documents.upload') },
                      { path: 'documents/bin', element: withPermission(<DocumentBinPage />, 'documents.view') },
                      { path: 'documents/templates', element: withPermission(<DocumentTemplatesPage />, 'documents.view') },
                      { path: 'documents/templates/new', element: withPermission(<TemplateEditorPage />, 'documents.manage') },
                      { path: 'documents/templates/:id/edit', element: withPermission(<TemplateEditorPage />, 'documents.manage') },
                      { path: 'documents/templates/:id/use', element: withPermission(<UseTemplatePage />, 'documents.view') },
                      { path: 'hearings', element: withPermission(<HearingsPage />, 'hearings.view') },
                      { path: 'appointments', element: withPlanFeature(withPermission(<AppointmentsPage />, 'appointments.view'), 'appointments') },
                      { path: 'calendar', element: withPermission(<CalendarPage />, 'calendar.view') },
                      { path: 'tasks', element: withPermission(<TasksPage />, 'tasks.view') },
                      { path: 'tasks/:id', element: withPermission(<TaskDetailPage />, 'tasks.view') },
                      { path: 'staff', element: withPermission(<StaffPage />, 'staff.view') },
                      { path: 'billing', element: withPermission(<BillingPage />, 'billing.view') },
                      { path: 'reports', element: withPermission(<ReportsPage />, 'reports.view') },
                      { path: 'my-report', element: withPermission(<MyReportPage />, 'matters.view') },
                      { path: 'notifications', element: <NotificationsPage /> },
                      { path: 'messages', element: withPlanFeature(withPermission(<MessagesPage />, 'messaging.view'), 'messaging') },
                      { path: 'assistant', element: withPlanFeature(<AssistantPage />, 'ai_summarization') },
                      {
                        path: 'administration',
                        element: withPermission(<AdministrationPage />, ['organization.view', 'members.view'], 'any'),
                      },
                    ],
                  },

                  // ── HR workspace — entirely separate shell, reached via
                  // "HR Workspace" in the profile menu, not the practice
                  // sidebar. No Matters/Clients/Documents in this tree at all.
                  {
                    path: 'hr',
                    element: withPlanFeature(<HrLayout />, 'hr_module'),
                    children: [
                      { index: true, element: <HrHome /> },
                      { path: 'employees', element: withPermission(<EmployeesPage />, 'staff.manage') },
                      { path: 'team-structure', element: withPermission(<TeamStructurePage />, ['staff.manage', 'departments.manage'], 'any') },
                      { path: 'onboarding', element: withPermission(<HrOnboardingPage />, 'onboarding.view_own') },
                      { path: 'leave', element: withPermission(<LeavePage />, 'leave.request') },
                      { path: 'requests', element: withPermission(<HrRequestsPage />, 'hr_requests.submit') },
                      { path: 'funds', element: withPlanFeature(withPermission(<FundsPage />, 'funds.request'), 'fund_requests') },
                      { path: 'funds/new', element: withPlanFeature(withPermission(<FundRequestFormPage />, 'funds.request'), 'fund_requests') },
                      { path: 'funds/:id', element: withPlanFeature(withPermission(<FundRequestPage />, 'funds.request'), 'fund_requests') },
                      { path: 'funds/:id/edit', element: withPlanFeature(withPermission(<FundRequestFormPage />, 'funds.request'), 'fund_requests') },
                      { path: 'payslips', element: withPlanFeature(withPermission(<MyPayslipsPage />, 'payroll.view_own'), 'payroll') },
                      { path: 'payroll', element: withPlanFeature(withPermission(<PayrollPage />, 'payroll.manage'), 'payroll') },
                      { path: 'retirements', element: withPlanFeature(withPermission(<RetirementsPage />, 'funds.request'), 'fund_requests') },
                      { path: 'approvals', element: withPlanFeature(withPermission(<ApprovalCentrePage />, ['funds.approve', 'funds.manage', 'leave.manage', 'hr_requests.manage'], 'any'), 'fund_requests') },
                      { path: 'settings', element: withPermission(<HrFinanceSettingsPage />, ['funds.approve', 'funds.manage', 'departments.manage', 'staff.manage', 'payroll.manage'], 'any') },
                      { path: 'documents', element: withPermission(<HrDocumentsPage />, 'hr_documents.view_own') },
                      { path: 'announcements', element: withPlanFeature(withPermission(<CircularsPage />, 'hr_announcements.view'), 'circulars') },
                      { path: 'announcements/new', element: withPlanFeature(withPermission(<CircularNewPage />, 'hr_announcements.manage'), 'circulars') },
                      { path: 'announcements/:id', element: withPlanFeature(withPermission(<CircularDetailPage />, 'hr_announcements.view'), 'circulars') },
                      { path: 'inventory', element: withPlanFeature(withPermission(<InventoryPage />, 'leave.request'), 'inventory') },
                      { path: 'inventory/new', element: withPlanFeature(withPermission(<InventoryItemFormPage />, 'inventory.manage'), 'inventory') },
                      { path: 'inventory/:id', element: withPlanFeature(withPermission(<InventoryItemPage />, 'leave.request'), 'inventory') },
                      { path: 'inventory/:id/edit', element: withPlanFeature(withPermission(<InventoryItemFormPage />, 'inventory.manage'), 'inventory') },
                      { path: 'power', element: withPlanFeature(withPermission(<PowerPage />, 'power.manage'), 'power_management') },
                      { path: 'power/sources/new', element: withPlanFeature(withPermission(<PowerSourceFormPage />, 'power.manage'), 'power_management') },
                      { path: 'power/sources/:id/edit', element: withPlanFeature(withPermission(<PowerSourceFormPage />, 'power.manage'), 'power_management') },
                      { path: 'surveys', element: withPlanFeature(withPermission(<SurveysPage />, 'leave.request'), 'surveys') },
                      { path: 'surveys/new', element: withPlanFeature(withPermission(<SurveyBuilderPage />, 'surveys.manage'), 'surveys') },
                      { path: 'surveys/:id', element: withPlanFeature(withPermission(<SurveyPage />, 'leave.request'), 'surveys') },
                      { path: 'surveys/:id/edit', element: withPlanFeature(withPermission(<SurveyBuilderPage />, 'surveys.manage'), 'surveys') },
                      { path: 'appraisals', element: withPlanFeature(withPermission(<AppraisalsPage />, 'leave.request'), 'appraisals') },
                      { path: 'appraisals/cycles/new', element: withPlanFeature(withPermission(<AppraisalCycleFormPage />, 'appraisals.manage'), 'appraisals') },
                      { path: 'appraisals/cycles/:id', element: withPlanFeature(withPermission(<AppraisalCyclePage />, 'appraisals.manage'), 'appraisals') },
                      { path: 'appraisals/cycles/:id/edit', element: withPlanFeature(withPermission(<AppraisalCycleFormPage />, 'appraisals.manage'), 'appraisals') },
                      { path: 'appraisals/:id', element: withPlanFeature(withPermission(<AppraisalPage />, 'leave.request'), 'appraisals') },
                      { path: 'reports', element: withPermission(<HrReportsPage />, 'hr.view_reports') },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
])
