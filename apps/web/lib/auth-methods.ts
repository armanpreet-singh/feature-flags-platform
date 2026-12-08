export const emailAndPasswordConfiguration = {
  enabled: true,
  minPasswordLength: 12,
  maxPasswordLength: 128,
  autoSignIn: false,
  // Do not create an authenticated session until the mailbox is verified.
  requireEmailVerification: true,
} as const;

export const emailVerificationConfiguration = {
  sendOnSignUp: true,
  // Avoid sending mail on every failed sign-in; the UI exposes an explicit resend action.
  sendOnSignIn: false,
  autoSignInAfterVerification: false,
  expiresIn: 60 * 60,
} as const;

export const passwordResetConfiguration = {
  resetPasswordTokenExpiresIn: 60 * 60,
  revokeSessionsOnPasswordReset: true,
} as const;
