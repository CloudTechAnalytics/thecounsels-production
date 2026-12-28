import * as React from 'react'
import { useSearchParams } from 'react-router-dom'
import { Building2, Users, ShieldCheck, CreditCard, LifeBuoy, HardDrive, MapPin, FileSpreadsheet, KeyRound } from 'lucide-react'
import { useAuth } from '@/features/auth/context/auth-provider'
import { usePermissions } from '@/features/auth/hooks/use-permissions'
import { MembersPanel } from '@/features/administration/components/members-panel'
import { OrganizationSettings } from '@/features/administration/components/organization-settings'
import { RolesViewer } from '@/features/administration/components/roles-viewer'
import { PlanSummary } from '@/features/administration/components/plan-summary'
import { StorageManagement } from '@/features/administration/components/storage-management'
import { BranchesTab } from '@/features/administration/components/branches-tab'
import { DataExportPanel } from '@/features/administration/components/data-export-panel'
import { FirmSupportPanel } from '@/features/support/components/firm-support-panel'
import { StaffAccessPanel } from '@/features/support/components/staff-access-panel'
import { useCanApproveStaffAccess } from '@/features/support/hooks/use-support'
import { PageHeader } from '@/shared/components/page-header'
import { Badge } from '@/shared/components/ui/badge'
import { cn } from '@/shared/lib/utils'

const TABS = [
  { key: 'organization', label: 'Organization', icon: Building2 },
  { key: 'members', label: 'Members', icon: Users },
  { key: 'branches', label: 'Branches', icon: MapPin },
  { key: 'roles', label: 'Roles & Permissions', icon: ShieldCheck },
  { key: 'plan', label: 'Plan & Billing', icon: CreditCard },
  { key: 'storage', label: 'Storage', icon: HardDrive },
  { key: 'export', label: 'Data Export', icon: FileSpreadsheet },
  { key: 'support', label: 'Support', icon: LifeBuoy },
  { key: 'access', label: 'Staff access', icon: KeyRound },
] as const
type Tab = (typeof TABS)[number]['key']

/** Organization administration — manage this firm. Firm-scoped only. */
export function AdministrationPage() {
  const { activeMembership, activeOrgId } = useAuth()
  const { has } = usePermissions()
  const [searchParams] = useSearchParams()
  // Staff access tab: firm owners and "Approve staff access" holders (0259).
  const { data: canApprove = false } = useCanApproveStaffAccess(activeOrgId)
  const tabs = TABS.filter((t) => t.key !== 'access' || canApprove)
  const fromUrl = searchParams.get('tab') as Tab | null
  const [tab, setTab] = React.useState<Tab>(fromUrl && tabs.some((t) => t.key === fromUrl) ? fromUrl : 'organization')
  // Links like /administration?tab=access (support-access banner, emails) switch tab.
  // Re-checked once canApprove loads, since the access tab only appears then.
  React.useEffect(() => {
    if (fromUrl && tabs.some((t) => t.key === fromUrl)) setTab(fromUrl)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromUrl, canApprove])

  if (!activeOrgId) return null

  if (!has('members.view') && !has('organization.view')) {
    return (
      <div>
        <PageHeader title="Firm Settings" />
        <p className="text-sm text-muted-foreground">
          You don't have access to firm administration. Contact your firm's Managing Partner.
        </p>
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="Firm Settings"
        description={`Manage ${activeMembership?.organization.name ?? 'your firm'} — profile, people, roles and plan.`}
        actions={<Badge variant="outline">{activeMembership?.role.name}</Badge>}
      />

      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-border">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              'flex items-center gap-1.5 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
              tab === t.key ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            <t.icon className="h-4 w-4" /> {t.label}
          </button>
        ))}
      </div>

      {tab === 'organization' && <OrganizationSettings />}
      {tab === 'members' && <MembersPanel organizationId={activeOrgId} onNavigateToPlan={() => setTab('plan')} />}
      {tab === 'branches' && <BranchesTab organizationId={activeOrgId} />}
      {tab === 'roles' && <RolesViewer />}
      {tab === 'plan' && <PlanSummary />}
      {tab === 'storage' && <StorageManagement organizationId={activeOrgId} />}
      {tab === 'export' && <DataExportPanel organizationId={activeOrgId} />}
      {tab === 'support' && <FirmSupportPanel organizationId={activeOrgId} />}
      {tab === 'access' && canApprove && <StaffAccessPanel organizationId={activeOrgId} />}
    </div>
  )
}
