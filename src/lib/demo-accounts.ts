/**
 * Demo accounts seeded by prisma/seed.ts share one password and sign in directly
 * with password only (no OTP email), so the demo can be explored immediately.
 * Keep this list in sync with prisma/seed.ts; every other account requires OTP.
 */
export const DEMO_EMAILS = [
  "admin@nkanyezi.dev",
  "owner@northfield.edu",
  "teacher@northfield.edu",
  "moderator@northfield.edu",
  "student@northfield.edu",
  "jordan@northfield.edu",
  "sofia@northfield.edu",
  "liam@northfield.edu",
  "aisha@northfield.edu",
  "ethan@northfield.edu",
  "parent@northfield.edu",
  "sponsor@northfield.edu",
  "company@northfield.edu",
  "teacher@sunnydays.creche",
  "amo@sunnydays.creche",
  "zoe@sunnydays.creche",
  "mila@sunnydays.creche",
  "maya@studiomath.io",
  "noah@studiomath.io",
  "ava@studiomath.io",
] as const;

const DEMO_EMAIL_SET = new Set<string>(DEMO_EMAILS);

export function isDemoAccount(email: string) {
  return DEMO_EMAIL_SET.has(email.trim().toLowerCase());
}
