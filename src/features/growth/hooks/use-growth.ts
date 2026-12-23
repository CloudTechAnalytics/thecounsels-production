import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { growthService } from '../services/growth.service'
import type { CallOutcome, CampaignFilters, CampaignRow, SequenceRow, SequenceStepRow, WhatsappConfig } from '@/shared/types/growth.types'
import type { PartnerRow, ReferralRow } from '@/shared/types/growth.types'
import type { AiConfig, DemoBookingRow, GrowthFollowupRow, GrowthLeadRow, KnowledgeDocumentRow, OutreachConfig, ScoringConfig, WebchatConfig, WebchatSessionRow } from '@/shared/types/growth.types'
import type { AssistantRequest, AssistantStatus } from '../services/growth.service'
import type { ImportRow } from '../lib/csv'
import type { LeadFormInput } from '../types'

export const growthKeys = {
  all: ['growth'] as const,
  canAdmin: ['growth', 'can-admin'] as const,
  partners: ['growth', 'partners'] as const,
  partner: (id: string) => ['growth', 'partner', id] as const,
  referrals: (partnerId?: string) => ['growth', 'referrals', partnerId ?? 'all'] as const,
  commission: (partnerId?: string) => ['growth', 'commission', partnerId ?? 'all'] as const,
  payouts: (partnerId?: string) => ['growth', 'payouts', partnerId ?? 'all'] as const,
  referredPayments: (partnerId?: string) => ['growth', 'referred-payments', partnerId ?? 'all'] as const,
  leads: ['growth', 'leads'] as const,
  lead: (id: string) => ['growth', 'lead', id] as const,
  firms: ['growth', 'firms'] as const,
  firm: (id: string) => ['growth', 'firm', id] as const,
  contacts: (firmId?: string) => ['growth', 'contacts', firmId ?? 'all'] as const,
  activities: (f: { leadId?: string; firmId?: string }) => ['growth', 'activities', f.leadId ?? '', f.firmId ?? ''] as const,
  followups: (leadId?: string) => ['growth', 'followups', leadId ?? 'all'] as const,
  suppressions: ['growth', 'suppressions'] as const,
  consents: (contactId: string) => ['growth', 'consents', contactId] as const,
  imports: ['growth', 'imports'] as const,
  overview: (p: unknown) => ['growth', 'overview', p] as const,
  unlinked: ['growth', 'unlinked-signups'] as const,
  subs: (ids: string[]) => ['growth', 'subscriptions', ids] as const,
  plans: ['growth', 'plans'] as const,
  people: ['growth', 'people'] as const,
  scoring: ['growth', 'scoring'] as const,
  outreach: ['growth', 'outreach'] as const,
  knowledge: ['growth', 'knowledge'] as const,
  knowledgeVersions: (id: string) => ['growth', 'knowledge-versions', id] as const,
  ai: ['growth', 'ai'] as const,
  assistantStatus: ['growth', 'assistant-status'] as const,
  agentRuns: ['growth', 'agent-runs'] as const,
  webchats: ['growth', 'webchats'] as const,
  webchatMessages: (id: string) => ['growth', 'webchat-messages', id] as const,
  webchatConfig: ['growth', 'webchat-config'] as const,
  demos: (leadId?: string) => ['growth', 'demos', leadId ?? 'all'] as const,
  campaigns: ['growth', 'campaigns'] as const,
  campaign: (id: string) => ['growth', 'campaign', id] as const,
  campaignMembers: (id: string) => ['growth', 'campaign-members', id] as const,
  audience: (f: unknown, b: string) => ['growth', 'audience', f, b] as const,
  replied: (id: string) => ['growth', 'campaign-replied', id] as const,
  emailEvents: ['growth', 'email-events'] as const,
  whatsapp: ['growth', 'whatsapp'] as const,
  calls: ['growth', 'calls'] as const,
  tasks: ['growth', 'tasks'] as const,
  taskComments: (id: string) => ['growth', 'task-comments', id] as const,
  sequences: ['growth', 'sequences'] as const,
  sequenceSteps: (id: string) => ['growth', 'sequence-steps', id] as const,
  enrollments: (f: unknown) => ['growth', 'enrollments', f] as const,
  report: (p: unknown) => ['growth', 'report', p] as const,
  noPhone: ['growth', 'no-phone'] as const,
}

/** Every write can move counts on several screens — refresh the whole growth cache. */
function useInvalidateGrowth() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: growthKeys.all })
}

// ── Reads ─────────────────────────────────────────────────────────────────────
export const useGrowthCanAdmin = () => useQuery({ queryKey: growthKeys.canAdmin, queryFn: growthService.canAdmin, staleTime: 5 * 60_000 })
export const useLeads = () => useQuery({ queryKey: growthKeys.leads, queryFn: growthService.listLeads })
export const useLead = (id: string | undefined) =>
  useQuery({ queryKey: growthKeys.lead(id ?? ''), enabled: Boolean(id), queryFn: () => growthService.getLead(id!) })
export const useFirms = () => useQuery({ queryKey: growthKeys.firms, queryFn: growthService.listFirms })
export const useFirm = (id: string | undefined) =>
  useQuery({ queryKey: growthKeys.firm(id ?? ''), enabled: Boolean(id), queryFn: () => growthService.getFirm(id!) })
export const useContacts = (firmId?: string) =>
  useQuery({ queryKey: growthKeys.contacts(firmId), queryFn: () => growthService.listContacts(firmId) })
export const useActivities = (filter: { leadId?: string; firmId?: string }) =>
  useQuery({
    queryKey: growthKeys.activities(filter),
    enabled: Boolean(filter.leadId || filter.firmId),
    queryFn: () => growthService.listActivities(filter),
  })
export const useFollowups = (leadId?: string) =>
  useQuery({ queryKey: growthKeys.followups(leadId), queryFn: () => growthService.listFollowups({ leadId }) })
export const useSuppressions = () => useQuery({ queryKey: growthKeys.suppressions, queryFn: growthService.listSuppressions })
export const useConsents = (contactId: string | undefined) =>
  useQuery({ queryKey: growthKeys.consents(contactId ?? ''), enabled: Boolean(contactId), queryFn: () => growthService.listConsents(contactId!) })
export const useImports = () => useQuery({ queryKey: growthKeys.imports, queryFn: growthService.listImports })
export const useGrowthOverview = (p: { from: Date; to: Date; owner: string | null; source: string | null }) =>
  useQuery({
    queryKey: growthKeys.overview({ from: p.from.toISOString().slice(0, 13), to: p.to.toISOString().slice(0, 13), owner: p.owner, source: p.source }),
    queryFn: () => growthService.overview(p),
  })
export const useUnlinkedSignups = () => useQuery({ queryKey: growthKeys.unlinked, queryFn: growthService.unlinkedSignups })
export const useLinkedSubscriptions = (orgIds: string[]) => {
  const ids = [...new Set(orgIds)].sort()
  return useQuery({ queryKey: growthKeys.subs(ids), enabled: ids.length > 0, queryFn: () => growthService.subscriptionsFor(ids) })
}
export const usePlanOptions = () => useQuery({ queryKey: growthKeys.plans, queryFn: growthService.listPlans, staleTime: 10 * 60_000 })
export const usePlatformPeople = () => useQuery({ queryKey: growthKeys.people, queryFn: growthService.listPlatformPeople, staleTime: 10 * 60_000 })
export const useScoring = () => useQuery({ queryKey: growthKeys.scoring, queryFn: growthService.getScoring })

// ── Writes ────────────────────────────────────────────────────────────────────
export function useCreateLead() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (input: LeadFormInput) => growthService.createLead(input), onSuccess: invalidate })
}
export function useUpdateLead() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<GrowthLeadRow> }) => growthService.updateLead(id, patch),
    onSuccess: invalidate,
  })
}
export function useDeleteLead() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (id: string) => growthService.deleteLead(id), onSuccess: invalidate })
}
export function useSaveFirm() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ input, id }: { input: Parameters<typeof growthService.saveFirm>[0]; id?: string }) => growthService.saveFirm(input, id),
    onSuccess: invalidate,
  })
}
export function useDeleteFirm() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (id: string) => growthService.deleteFirm(id), onSuccess: invalidate })
}
export function useSaveContact() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ input, id }: { input: Parameters<typeof growthService.saveContact>[0]; id?: string }) => growthService.saveContact(input, id),
    onSuccess: invalidate,
  })
}
export function useDeleteContact() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (id: string) => growthService.deleteContact(id), onSuccess: invalidate })
}
export function useLogActivity() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: growthService.logActivity, onSuccess: invalidate })
}
export function useSaveFollowup() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ input, id }: { input: Partial<GrowthFollowupRow> & { lead_id: string; title: string; due_at: string }; id?: string }) =>
      growthService.saveFollowup(input, id),
    onSuccess: invalidate,
  })
}
export function useSetFollowupStatus() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ id, status, outcome }: { id: string; status: GrowthFollowupRow['status']; outcome?: string }) =>
      growthService.setFollowupStatus(id, status, outcome),
    onSuccess: invalidate,
  })
}
export function useDeleteFollowup() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (id: string) => growthService.deleteFollowup(id), onSuccess: invalidate })
}
export function useDoNotContact() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ contactId, reason }: { contactId: string; reason?: string }) => growthService.setDoNotContact(contactId, reason),
    onSuccess: invalidate,
  })
}
export function useClearDoNotContact() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (contactId: string) => growthService.clearDoNotContact(contactId), onSuccess: invalidate })
}
export function useRecordConsent() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: growthService.recordConsent, onSuccess: invalidate })
}
export function useAddSuppression() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ kind, value, reason }: { kind: 'email' | 'phone' | 'domain'; value: string; reason?: string }) =>
      growthService.addSuppression(kind, value, reason),
    onSuccess: invalidate,
  })
}
export function useRemoveSuppression() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (id: string) => growthService.removeSuppression(id), onSuccess: invalidate })
}
export function useImportLeads() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ rows, fileName, ownerId }: { rows: ImportRow[]; fileName: string; ownerId: string | null }) =>
      growthService.importLeads(rows, fileName, ownerId),
    onSuccess: invalidate,
  })
}
export function useUndoImport() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (batchId: string) => growthService.undoImport(batchId), onSuccess: invalidate })
}
export const useKnowledge = () => useQuery({ queryKey: growthKeys.knowledge, queryFn: growthService.listKnowledge })
export const useKnowledgeVersions = (id: string | undefined) =>
  useQuery({ queryKey: growthKeys.knowledgeVersions(id ?? ''), enabled: Boolean(id), queryFn: () => growthService.listKnowledgeVersions(id!) })
export function useSaveKnowledge() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ input, id }: { input: Partial<KnowledgeDocumentRow> & { title: string; body: string }; id?: string }) => growthService.saveKnowledge(input, id),
    onSuccess: invalidate,
  })
}
export function useDeleteKnowledge() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (id: string) => growthService.deleteKnowledge(id), onSuccess: invalidate })
}
export const useAiSettings = () => useQuery({ queryKey: growthKeys.ai, queryFn: growthService.getAi })
export function useSaveAi() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (ai: AiConfig) => growthService.saveAi(ai), onSuccess: invalidate })
}
export const useAssistantStatus = () =>
  useQuery({
    queryKey: growthKeys.assistantStatus,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => (await growthService.askAssistant({ task: 'status' })) as unknown as AssistantStatus,
  })
export const useAgentRuns = () => useQuery({ queryKey: growthKeys.agentRuns, queryFn: () => growthService.listAgentRuns(30) })
export function useAskAssistant() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (req: AssistantRequest) => growthService.askAssistant(req),
    onSuccess: () => qc.invalidateQueries({ queryKey: growthKeys.agentRuns }),
  })
}
export const useWebchats = () => useQuery({ queryKey: growthKeys.webchats, queryFn: growthService.listWebchats, refetchInterval: 60_000 })
export const useWebchatMessages = (id: string | undefined) =>
  useQuery({ queryKey: growthKeys.webchatMessages(id ?? ''), enabled: Boolean(id), queryFn: () => growthService.listWebchatMessages(id!) })
export function useSetWebchatStatus() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ id, status, userId }: { id: string; status: WebchatSessionRow['status']; userId: string | null }) => growthService.setWebchatStatus(id, status, userId),
    onSuccess: invalidate,
  })
}
export function useDeleteWebchat() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (id: string) => growthService.deleteWebchat(id), onSuccess: invalidate })
}
export const useWebchatConfig = () => useQuery({ queryKey: growthKeys.webchatConfig, queryFn: growthService.getWebchatConfig })
export function useSaveWebchatConfig() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (c: WebchatConfig) => growthService.saveWebchatConfig(c), onSuccess: invalidate })
}
export const useDemos = (leadId?: string) => useQuery({ queryKey: growthKeys.demos(leadId), queryFn: () => growthService.listDemos(leadId) })
export function useSaveDemo() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ input, id }: { input: Partial<DemoBookingRow> & { lead_id: string }; id?: string }) => growthService.saveDemo(input, id),
    onSuccess: invalidate,
  })
}
export const useCampaigns = () => useQuery({ queryKey: growthKeys.campaigns, queryFn: growthService.listCampaigns })
export const useCampaign = (id: string | undefined) =>
  useQuery({ queryKey: growthKeys.campaign(id ?? ''), enabled: Boolean(id), queryFn: () => growthService.getCampaign(id!) })
export const useCampaignMembers = (id: string | undefined) =>
  useQuery({ queryKey: growthKeys.campaignMembers(id ?? ''), enabled: Boolean(id), queryFn: () => growthService.listCampaignMembers(id!), refetchInterval: 60_000 })
export const useCampaignAudience = (filters: CampaignFilters, basis: CampaignRow['lawful_basis'], enabled = true) =>
  useQuery({ queryKey: growthKeys.audience(filters, basis), enabled, queryFn: () => growthService.campaignAudience(filters, basis) })
export const useRepliedLeads = (campaignId: string, leadIds: string[], since: string | null) =>
  useQuery({ queryKey: [...growthKeys.replied(campaignId), leadIds.length, since], enabled: Boolean(since && leadIds.length), queryFn: () => growthService.repliedLeadIds(leadIds, since!) })
export function useSaveCampaign() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ input, id }: { input: Partial<CampaignRow> & { name: string }; id?: string }) => growthService.saveCampaign(input, id),
    onSuccess: invalidate,
  })
}
export function useDeleteCampaign() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (id: string) => growthService.deleteCampaign(id), onSuccess: invalidate })
}
export function useCampaignAction() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ action, id }: { action: 'approve_campaign' | 'unapprove_campaign' | 'launch_campaign' | 'cancel_campaign'; id: string }) =>
      growthService.campaignAction(action, id),
    onSuccess: invalidate,
  })
}
export const useEmailEventCount = () => useQuery({ queryKey: growthKeys.emailEvents, queryFn: growthService.emailEventCount })
export const useWhatsapp = () => useQuery({ queryKey: growthKeys.whatsapp, queryFn: growthService.getWhatsapp })
export function useSaveWhatsapp() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (w: WhatsappConfig) => growthService.saveWhatsapp(w), onSuccess: invalidate })
}
export const useSequences = () => useQuery({ queryKey: growthKeys.sequences, queryFn: growthService.listSequences })
export const useSequenceSteps = (id: string | undefined) =>
  useQuery({ queryKey: growthKeys.sequenceSteps(id ?? ''), enabled: Boolean(id), queryFn: () => growthService.listSequenceSteps(id!) })
export const useEnrollments = (f: { sequenceId?: string; leadId?: string }) =>
  useQuery({ queryKey: growthKeys.enrollments(f), enabled: Boolean(f.sequenceId || f.leadId), queryFn: () => growthService.listEnrollments(f) })
export function useSaveSequence() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ seq, steps, id }: { seq: Partial<SequenceRow> & { name: string }; steps: Omit<SequenceStepRow, 'id' | 'sequence_id'>[]; id?: string }) =>
      growthService.saveSequence(seq, steps, id),
    onSuccess: invalidate,
  })
}
export function useSetSequenceActive() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: ({ id, active }: { id: string; active: boolean }) => growthService.setSequenceActive(id, active), onSuccess: invalidate })
}
export function useDeleteSequence() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (id: string) => growthService.deleteSequence(id), onSuccess: invalidate })
}
export function useEnroll() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: ({ sequenceId, leadIds }: { sequenceId: string; leadIds: string[] }) => growthService.enroll(sequenceId, leadIds), onSuccess: invalidate })
}
export function useStopEnrollment() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (id: string) => growthService.stopEnrollment(id), onSuccess: invalidate })
}
export const useReport = (from: Date, to: Date) =>
  useQuery({ queryKey: growthKeys.report({ f: from.toISOString().slice(0, 13), t: to.toISOString().slice(0, 13) }), queryFn: () => growthService.report(from, to) })
export function useSyncSignups() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: growthService.syncSignupStages, onSuccess: invalidate })
}
export const useTeamTasks = () => useQuery({ queryKey: growthKeys.tasks, queryFn: growthService.listTasks })
export const useTaskComments = (id: string | undefined) =>
  useQuery({ queryKey: growthKeys.taskComments(id ?? ''), enabled: Boolean(id), queryFn: () => growthService.listTaskComments(id!) })
export function useSaveTask() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ input, id }: { input: Parameters<typeof growthService.saveTask>[0]; id?: string }) => growthService.saveTask(input, id),
    onSuccess: invalidate,
  })
}
export function useDeleteTask() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (id: string) => growthService.deleteTask(id), onSuccess: invalidate })
}
export function useAddTaskComment() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ taskId, body, authorId }: { taskId: string; body: string; authorId: string }) => growthService.addTaskComment(taskId, body, authorId),
    onSuccess: invalidate,
  })
}
export const useCallList = () => useQuery({ queryKey: growthKeys.calls, queryFn: growthService.callList })
export const useLeadsWithoutPhone = () => useQuery({ queryKey: growthKeys.noPhone, queryFn: growthService.leadsWithoutPhone })
export function useLogCall() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ leadId, outcome, notes, callbackAt }: { leadId: string; outcome: CallOutcome; notes: string; callbackAt: string | null }) =>
      growthService.logCall(leadId, outcome, notes, callbackAt),
    onSuccess: invalidate,
  })
}
export function useSetLeadWhatsapp() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: ({ leadId, number }: { leadId: string; number: string | null }) => growthService.setLeadWhatsapp(leadId, number), onSuccess: invalidate })
}
export function useSetFirmPhone() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: ({ firmId, phone }: { firmId: string; phone: string }) => growthService.setFirmPhone(firmId, phone), onSuccess: invalidate })
}
export const useOutreach = () => useQuery({ queryKey: growthKeys.outreach, queryFn: growthService.getOutreach })
export function useSaveOutreach() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (o: OutreachConfig) => growthService.saveOutreach(o), onSuccess: invalidate })
}
export function useBulkFollowupStatus() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ ids, status }: { ids: string[]; status: GrowthFollowupRow['status'] }) => growthService.setFollowupsStatus(ids, status),
    onSuccess: invalidate,
  })
}
export function useSaveScoring() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (s: ScoringConfig) => growthService.saveScoring(s), onSuccess: invalidate })
}

// -- Referral partners --------------------------------------------------------
export const usePartners = () => useQuery({ queryKey: growthKeys.partners, queryFn: growthService.listPartners })
export const useApplicationChecks = (id: string, enabled = true) =>
  useQuery({ queryKey: ['growth', 'application-checks', id], queryFn: () => growthService.applicationChecks(id), enabled: !!id && enabled })
export const usePartner = (id: string) => useQuery({ queryKey: growthKeys.partner(id), queryFn: () => growthService.getPartner(id), enabled: !!id })
export const useReferrals = (partnerId?: string) => useQuery({ queryKey: growthKeys.referrals(partnerId), queryFn: () => growthService.listReferrals(partnerId) })
export const useCommissionLines = (partnerId?: string) =>
  useQuery({ queryKey: growthKeys.commission(partnerId), queryFn: () => growthService.commissionLines(partnerId) })
export const usePayouts = (partnerId?: string) => useQuery({ queryKey: growthKeys.payouts(partnerId), queryFn: () => growthService.listPayouts(partnerId) })
export const useReferredPayments = (partnerId?: string) =>
  useQuery({ queryKey: growthKeys.referredPayments(partnerId), queryFn: () => growthService.referredPayments(partnerId) })
export function useSavePartner() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<PartnerRow> & { full_name: string } }) => growthService.savePartner(input, id),
    onSuccess: invalidate,
  })
}
export function useDecidePartner() {
  const invalidate = useInvalidateGrowth()
  return useMutation({
    mutationFn: ({ id, approve, reason }: { id: string; approve: boolean; reason?: string }) => growthService.decidePartner(id, approve, reason),
    onSuccess: invalidate,
  })
}
export function useResetPartnerLink() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (id: string) => growthService.resetPartnerLink(id), onSuccess: invalidate })
}
export function useDeletePartner() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (id: string) => growthService.deletePartner(id), onSuccess: invalidate })
}
export function useRegisterReferral() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: growthService.registerReferral, onSuccess: invalidate })
}
export function useUpdateReferral() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: ({ id, patch }: { id: string; patch: Partial<ReferralRow> }) => growthService.updateReferral(id, patch), onSuccess: invalidate })
}
export function useDeleteReferral() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (id: string) => growthService.deleteReferral(id), onSuccess: invalidate })
}
export function useAddPayout() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: growthService.addPayout, onSuccess: invalidate })
}
export function useDeletePayout() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (id: string) => growthService.deletePayout(id), onSuccess: invalidate })
}
export function useRecordPayment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: growthService.recordPayment,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: growthKeys.all })
      qc.invalidateQueries({ queryKey: ['platform'] })
    },
  })
}
export const usePaymentContext = (orgId: string | undefined, enabled = true) =>
  useQuery({ queryKey: ['growth', 'payment-context', orgId], queryFn: () => growthService.paymentContext(orgId!), enabled: !!orgId && enabled })
export const useUnpaidActiveReferrals = (enabled = true) =>
  useQuery({ queryKey: ['growth', 'unpaid-active'], queryFn: growthService.unpaidActiveReferrals, enabled })
/** Growth + Platform Console data both depend on the payment ledger. */
function useInvalidateLedger() {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: growthKeys.all })
    void qc.invalidateQueries({ queryKey: ['platform'] })
  }
}
export function useDeletePayment() {
  const invalidate = useInvalidateLedger()
  return useMutation({ mutationFn: ({ id, reason }: { id: string; reason?: string }) => growthService.deletePayment(id, reason), onSuccess: invalidate })
}
export function useSetPaymentRefunded() {
  const invalidate = useInvalidateLedger()
  return useMutation({
    mutationFn: ({ id, refunded, refundedAt }: { id: string; refunded: boolean; refundedAt?: string }) => growthService.setPaymentRefunded(id, refunded, refundedAt),
    onSuccess: invalidate,
  })
}
export function useDeleteRecordedPayment() {
  const invalidate = useInvalidateGrowth()
  return useMutation({ mutationFn: (id: string) => growthService.deleteRecordedPayment(id), onSuccess: invalidate })
}

/** Has this contact asked not to be contacted (flag, or email/phone/domain on the suppression list)? */
export function isSuppressed(
  contact: { email: string | null; phone: string | null; do_not_contact_at?: string | null } | null | undefined,
  suppressions: { kind: string; value: string }[],
): boolean {
  if (!contact) return false
  if (contact.do_not_contact_at) return true
  const domain = contact.email?.split('@')[1]?.toLowerCase()
  return suppressions.some(
    (s) =>
      (s.kind === 'email' && s.value === contact.email) ||
      (s.kind === 'phone' && s.value === contact.phone) ||
      (s.kind === 'domain' && domain && s.value === domain),
  )
}
