import "server-only";

// Keep the runtime entry point server-only while allowing the pinned Better Auth
// CLI to load the same configuration for schema migration and validation.
export {
  auth,
  getPendingOrganizationInvitationPermissions,
  getPendingOrganizationInvitationManagerData,
  organizationInvitationResendEnabled,
  organizationInvitationResendIngressRequired,
  organizationInvitationResendPublicOrigin,
  OrganizationInvitationResendError,
  resendPendingOrganizationInvitation,
} from "./auth-config";
