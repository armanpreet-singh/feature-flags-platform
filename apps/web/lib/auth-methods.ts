export const emailAndPasswordConfiguration = {
  enabled: true,
  minPasswordLength: 12,
  maxPasswordLength: 128,
  autoSignIn: false,
  // No transactional email provider is configured yet. Do not require
  // verification until the delivery flow is implemented and tested.
  requireEmailVerification: false,
} as const;

export const passwordResetConfiguration = {
  resetPasswordTokenExpiresIn: 60 * 60,
  revokeSessionsOnPasswordReset: true,
} as const;
