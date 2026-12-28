import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supportService, type TicketFilters } from '@/features/support/services/support.service'
import { supabase } from '@/shared/lib/supabase'

export function useTickets(filters: TicketFilters = {}) {
  return useQuery({
    queryKey: ['support', 'tickets', filters],
    queryFn: () => supportService.listTickets(filters),
  })
}

export function useTicket(id: string | null) {
  return useQuery({
    queryKey: ['support', 'ticket', id],
    enabled: Boolean(id),
    queryFn: () => supportService.getTicket(id!),
  })
}

function useInvalidate() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: ['support'] })
}

export function useCreateTicket() {
  const invalidate = useInvalidate()
  return useMutation({ mutationFn: supportService.createTicket, onSuccess: invalidate })
}

export function useUpdateTicket() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (args: { id: string; organizationId: string; patch: Parameters<typeof supportService.updateTicket>[2] }) =>
      supportService.updateTicket(args.id, args.organizationId, args.patch),
    onSuccess: invalidate,
  })
}

export function useAddTicketMessage() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (args: { ticketId: string; body: string }) => supportService.addMessage(args.ticketId, args.body),
    onSuccess: invalidate,
  })
}

export function useFirmRecipients(organizationId: string | undefined) {
  return useQuery({
    queryKey: ['support', 'recipients', organizationId],
    enabled: Boolean(organizationId),
    queryFn: () => supportService.listFirmRecipients(organizationId!),
  })
}

export function useMessageFirm() {
  const invalidate = useInvalidate()
  return useMutation({ mutationFn: supportService.messageFirm, onSuccess: invalidate })
}

/** Keeps an open conversation current while either side is typing back. */
export function useLiveTicket(id: string | null) {
  const qc = useQueryClient()
  React.useEffect(() => {
    if (!id) return
    const channel = supabase
      .channel(`ticket:${id}:${Date.now()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'support_ticket_messages', filter: `ticket_id=eq.${id}` },
        () => qc.invalidateQueries({ queryKey: ['support'] }))
      .subscribe()
    const poll = window.setInterval(() => qc.invalidateQueries({ queryKey: ['support', 'ticket', id] }), 20000)
    return () => { supabase.removeChannel(channel); window.clearInterval(poll) }
  }, [id, qc])
}

/** Unread messages from The Counsel for me in this firm: { ticketId: count }. */
export function useCounselUnread(organizationId: string | null | undefined) {
  return useQuery({
    queryKey: ['support', 'unread', organizationId],
    enabled: Boolean(organizationId),
    queryFn: () => supportService.unreadCounselMessages(organizationId!),
    refetchInterval: 60000,
  })
}

/** Marks a conversation read once it is open (and again when new messages arrive). */
export function useMarkTicketRead(ticketId: string | null, enabled: boolean, messageCount: number) {
  const qc = useQueryClient()
  React.useEffect(() => {
    if (!ticketId || !enabled) return
    supportService.markRead(ticketId).then(() => qc.invalidateQueries({ queryKey: ['support', 'unread'] })).catch(() => {})
  }, [ticketId, enabled, messageCount, qc])
}

export function usePlatformNeedsReplyCount() {
  return useQuery({ queryKey: ['support', 'needs-reply'], queryFn: supportService.countNeedingReply, refetchInterval: 60000 })
}

export function useDeleteTicket() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (args: { id: string; organizationId: string; ticketNumber: string | null }) =>
      supportService.deleteTicket(args.id, args.organizationId, args.ticketNumber),
    onSuccess: invalidate,
  })
}

/** Firm side — open requests and sessions, kept current in realtime so a
 * request (or an emergency session) shows up the moment it happens. */
export function useOpenSupportSessions(organizationId: string | null) {
  const qc = useQueryClient()
  const query = useQuery({
    queryKey: ['support', 'open-sessions', organizationId ?? 'none'],
    enabled: Boolean(organizationId),
    queryFn: () => supportService.listOpenSessions(organizationId!),
    // Re-check now and then so a session that runs out drops off the banner.
    refetchInterval: 60000,
  })

  React.useEffect(() => {
    if (!organizationId) return
    const channel = supabase
      .channel(`support-sessions:${organizationId}:${Date.now()}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'support_sessions', filter: `organization_id=eq.${organizationId}` },
        () => qc.invalidateQueries({ queryKey: ['support'] }),
      )
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [organizationId, qc])

  return query
}

/** Every request and session for a firm (history). */
export function useOrgSupportSessions(organizationId: string | null | undefined) {
  return useQuery({
    queryKey: ['support', 'org-sessions', organizationId ?? 'none'],
    enabled: Boolean(organizationId),
    queryFn: () => supportService.listOrgSessions(organizationId!),
  })
}

export function useGrantSupportSession() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (args: { id: string; minutes: number }) => supportService.grantSupportSession(args.id, args.minutes),
    onSuccess: invalidate,
  })
}

export function useDenySupportSession() {
  const invalidate = useInvalidate()
  return useMutation({ mutationFn: (id: string) => supportService.denySupportSession(id), onSuccess: invalidate })
}

export function useEndSupportSession() {
  const invalidate = useInvalidate()
  return useMutation({ mutationFn: (id: string) => supportService.endSupportSession(id), onSuccess: invalidate })
}

/** Can I let staff into this firm? Asked of the database (0259). */
export function useCanApproveStaffAccess(organizationId: string | null | undefined) {
  return useQuery({
    queryKey: ['support', 'can-approve', organizationId ?? 'none'],
    enabled: Boolean(organizationId),
    staleTime: 5 * 60_000,
    queryFn: () => supportService.canApproveStaffAccess(organizationId!),
  })
}

export function useStaffAccessApprovers(organizationId: string | null | undefined) {
  return useQuery({
    queryKey: ['support', 'approvers', organizationId ?? 'none'],
    enabled: Boolean(organizationId),
    queryFn: () => supportService.listStaffAccessApprovers(organizationId!),
  })
}

export function useSetEmergencyAccess() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (args: { organizationId: string; allowed: boolean }) =>
      supportService.setEmergencyAccess(args.organizationId, args.allowed),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['support'] })
      void qc.invalidateQueries({ queryKey: ['organization'] })
      void qc.invalidateQueries({ queryKey: ['platform'] })
    },
  })
}

/** Does this firm allow emergency staff access? (0259, default yes) */
export function useEmergencyAccessAllowed(organizationId: string | null | undefined) {
  return useQuery({
    queryKey: ['organization', organizationId ?? 'none', 'emergency-access'],
    enabled: Boolean(organizationId),
    queryFn: async () => {
      const { data, error } = await supabase.from('organizations').select('allow_emergency_access').eq('id', organizationId!).single()
      if (error) throw error
      return (data as { allow_emergency_access: boolean }).allow_emergency_access
    },
  })
}
