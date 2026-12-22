/**
 * Set reasons for rejecting a partner application and for declining a
 * firm referral. Application reasons have an internal label (kept on the
 * record) and a key the rejection email turns into a polite line
 * (partner-notify, event partner_rejected). Referral reasons are shown to
 * the partner as written (email and their earnings page), so they are
 * phrased for them.
 */
export const APPLICATION_REJECT_REASONS = [
  { key: 'incomplete', label: 'Details incomplete or couldn’t be verified', hint: 'Wrong or missing contact details, a name that doesn’t match, or details you couldn’t confirm.' },
  { key: 'unreachable', label: 'Couldn’t reach them to confirm', hint: 'No answer on the phone or email they gave.' },
  { key: 'duplicate', label: 'Already applied or already a partner', hint: 'A second application from the same person.' },
  { key: 'conflict', label: 'Conflict of interest', hint: 'For example, they would mostly “refer” their own firm or employer (clause 7.5).' },
  { key: 'competitor', label: 'Works for a competing software provider', hint: 'They sell or represent another practice management product.' },
  { key: 'not_fit', label: 'Not a fit for the programme right now', hint: 'No real connection to law firms, or a market you don’t serve yet.' },
  { key: 'misconduct', label: 'Earlier partnership ended for misconduct', hint: 'A previous partnership ended because of misconduct or misrepresentation.' },
  { key: 'other', label: 'Other', hint: 'Write the reason below.' },
] as const
export type ApplicationRejectKey = (typeof APPLICATION_REJECT_REASONS)[number]['key']

export const REFERRAL_DECLINE_REASONS = [
  'We were already in contact with this firm before your referral (clause 7.4(b)).',
  'The firm is already a customer of The Counsel.',
  'Another partner registered this firm first (clause 7.6).',
  'The firm hadn’t agreed to be contacted by us (clause 7.2).',
  'It is your own firm or a family member’s firm (clause 7.5).',
  'It is not a law firm or legal practice.',
  'We couldn’t reach the firm with the details given.',
] as const
