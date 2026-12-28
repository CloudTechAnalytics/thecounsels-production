/**
 * The two ways into The Counsel offered on /get-started (0256). Both are the
 * same product for law firms; the door only decides the first screen, and
 * for HR which plan the free trial runs on (Business, so payroll, appraisals
 * and the rest aren't locked).
 *
 * Carried in localStorage from /get-started → /auth/register → /onboarding
 * (the same way the pricing page carries an intended plan), then saved on the
 * firm with set_signup_door() right after it is created.
 */
export type SignupDoor = 'firm' | 'hr'

const KEY = 'counsel.signup_door'

export function saveSignupDoor(door: string | null | undefined) {
  if (door === 'firm' || door === 'hr') localStorage.setItem(KEY, door)
}

export function readSignupDoor(): SignupDoor | null {
  const v = localStorage.getItem(KEY)
  return v === 'firm' || v === 'hr' ? v : null
}

export function clearSignupDoor() {
  localStorage.removeItem(KEY)
}

export const DOOR_LABEL: Record<SignupDoor, string> = {
  firm: 'Run your whole firm',
  hr: 'HR management',
}
