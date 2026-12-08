export const emailAndPasswordConfiguration = {
  enabled: true,
  minPasswordLength: 12,
  maxPasswordLength: 128,
  autoSignIn: false,
  // No transactional email provider is configured yet. Do not require
  // verification until the delivery flow is implemented and tested.
  requireEmailVerification: false,
} as const;
\nexport const passwordResetConfiguration = {\n  resetPasswordTokenExpiresIn: 60 * 60,\n  revokeSessionsOnPasswordReset: true,\n} as const;\n