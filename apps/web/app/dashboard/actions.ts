"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import {
  acceptApprovalDelegationForActiveOrganization,
  approveApprovalRequestForActiveOrganization,
  createApprovalDelegationForActiveOrganization,
  declineApprovalDelegationForActiveOrganization,
  revokeApprovalDelegationForActiveOrganization,
  cancelApprovalRequestForActiveOrganization,
  archiveFlagForProject,
  createFlagForProject,
  createProjectForActiveOrganization,
  FeatureApiError,
  rejectApprovalRequestForActiveOrganization,
  requestFlagConfigurationForEnvironment,
  updateApprovalPolicyForActiveOrganization,
  updateFlagForProject,
} from "@/lib/feature-api";
import { auth } from "@/lib/auth";
import {
  parseFeatureFlagInput,
  parseProjectInput,
} from "@/lib/feature-dashboard-input.mjs";
import {
  getFlagArchiveRedirectUrl,
  performArchiveFlagMutation,
  performUpdateFlagMutation,
} from "@/lib/feature-dashboard-mutations.mjs";
import {
  isApprovalRequestId,
  performApprovalRequestCancellation,
  performApprovalPolicyUpdate,
  performApprovalDelegationCreate,
  performApprovalDelegationTransition,
  performFlagConfigurationProposal,
} from "@/lib/approval-dashboard.mjs";

export interface DashboardActionState {
  status: "idle" | "success" | "error";
  message: string;
  resourceId?: string;
}

const initialFailure = (message: string): DashboardActionState => ({
  status: "error",
  message,
});

export async function createProjectAction(
  _previousState: DashboardActionState,
  formData: FormData,
): Promise<DashboardActionState> {
  const parsed = parseProjectInput({
    name: formData.get("name"),
    slug: formData.get("slug"),
  });

  if (!parsed.success) return initialFailure(parsed.message);

  try {
    const project = await createProjectForActiveOrganization(parsed.data);
    revalidatePath("/dashboard");
    return {
      status: "success",
      message: "Project created.",
      resourceId: project.id,
    };
  } catch (error) {
    return initialFailure(
      error instanceof FeatureApiError
        ? error.message
        : "The project could not be created. Try again.",
    );
  }
}

export async function createFlagAction(
  projectId: string,
  _previousState: DashboardActionState,
  formData: FormData,
): Promise<DashboardActionState> {
  const parsed = parseFeatureFlagInput({
    key: formData.get("key"),
    name: formData.get("name"),
    description: formData.get("description"),
  });

  if (!parsed.success) return initialFailure(parsed.message);

  try {
    const flag = await createFlagForProject(projectId, parsed.data);
    revalidatePath("/dashboard");
    return {
      status: "success",
      message: "Feature flag created. It starts disabled in each active project environment.",
      resourceId: flag.id,
    };
  } catch (error) {
    return initialFailure(
      error instanceof FeatureApiError
        ? error.message
        : "The feature flag could not be created. Try again.",
    );
  }
}

export async function updateFlagAction(
  projectId: string,
  flagId: string,
  _previousState: DashboardActionState,
  formData: FormData,
): Promise<DashboardActionState> {
  return performUpdateFlagMutation({
    projectId,
    flagId,
    formData,
    updateFlag: updateFlagForProject,
    FeatureApiError,
    revalidate: revalidatePath,
  });
}

export async function archiveFlagAction(
  projectId: string,
  flagId: string,
  _previousState: DashboardActionState,
  _formData: FormData,
): Promise<DashboardActionState> {
  const result = await performArchiveFlagMutation({
    projectId,
    flagId,
    archiveFlag: archiveFlagForProject,
    FeatureApiError,
    revalidate: revalidatePath,
  });

  if (result.status === "success") {
    redirect(getFlagArchiveRedirectUrl(projectId));
  }

  return result;
}

export async function requestFlagEnvironmentConfigurationAction(
  projectId: string,
  flagId: string,
  environmentId: string,
  _previousState: DashboardActionState,
  formData: FormData,
): Promise<DashboardActionState> {
  return performFlagConfigurationProposal({
    projectId,
    flagId,
    environmentId,
    formData,
    requestConfiguration: requestFlagConfigurationForEnvironment,
    FeatureApiError,
    revalidate: revalidatePath,
  });
}

function getApprovalActionErrorCode(error: unknown): string {
  if (error instanceof FeatureApiError && error.status === 403) return "forbidden";
  if (error instanceof FeatureApiError && error.status === 404) return "not-found";
  if (error instanceof FeatureApiError && error.status === 409) return "conflict";
  if (error instanceof FeatureApiError && [400, 422].includes(error.status)) return "invalid";
  return "unavailable";
}

async function decideApprovalRequest(
  formData: FormData,
  decision: "approve" | "reject",
): Promise<never> {
  const approvalRequestId = formData.get("approvalRequestId");
  if (typeof approvalRequestId !== "string" || !isApprovalRequestId(approvalRequestId)) {
    redirect("/dashboard/approvals?error=invalid");
  }

  try {
    if (decision === "approve") {
      await approveApprovalRequestForActiveOrganization(approvalRequestId);
    } else {
      await rejectApprovalRequestForActiveOrganization(approvalRequestId);
    }
  } catch (error) {
    const code = getApprovalActionErrorCode(error);
    redirect("/dashboard/approvals?error=" + encodeURIComponent(code));
  }

  for (const path of ["/dashboard", "/dashboard/approvals"]) {
    try {
      revalidatePath(path);
    } catch (error) {
      console.error("Dashboard revalidation failed after an approval decision.", error);
    }
  }
  redirect("/dashboard/approvals?status=all&notice=decision-recorded");
}

export async function approveApprovalRequestAction(formData: FormData): Promise<never> {
  return decideApprovalRequest(formData, "approve");
}

export async function rejectApprovalRequestAction(formData: FormData): Promise<never> {
  return decideApprovalRequest(formData, "reject");
}

export async function cancelApprovalRequestAction(formData: FormData): Promise<never> {
  const result = await performApprovalRequestCancellation({
    approvalRequestId: formData.get("approvalRequestId"),
    cancelRequest: cancelApprovalRequestForActiveOrganization,
    FeatureApiError,
    revalidate: revalidatePath,
  });

  if (result.status === "error") {
    redirect("/dashboard/approvals?error=" + encodeURIComponent(result.code));
  }

  redirect("/dashboard/approvals?status=cancelled&notice=request-cancelled");
}

export async function updateApprovalPolicyAction(
  _previousState: DashboardActionState,
  formData: FormData,
): Promise<DashboardActionState> {
  return performApprovalPolicyUpdate({
    formData,
    updatePolicy: updateApprovalPolicyForActiveOrganization,
    FeatureApiError,
    revalidate: revalidatePath,
  });
}



async function transitionApprovalDelegation(
  formData: FormData,
  operation: "accept" | "decline" | "revoke",
): Promise<DashboardActionState> {
  const transition =
    operation === "accept"
      ? acceptApprovalDelegationForActiveOrganization
      : operation === "decline"
        ? declineApprovalDelegationForActiveOrganization
        : revokeApprovalDelegationForActiveOrganization;

  return performApprovalDelegationTransition({
    delegationId: formData.get("delegationId"),
    operation,
    transition,
    FeatureApiError,
    revalidate: revalidatePath,
  });
}

export async function createApprovalDelegationAction(
  _previousState: DashboardActionState,
  formData: FormData,
): Promise<DashboardActionState> {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) {
    return initialFailure("Sign in again before creating an approval delegation.");
  }
  const organizationId = session.session.activeOrganizationId;
  if (!organizationId) {
    return initialFailure("Select an active organization before creating a delegation.");
  }

  let roles: string[];
  try {
    const activeMember = await auth.api.getActiveMemberRole({ headers: requestHeaders });
    roles = activeMember.role.split(",").map((role) => role.trim());
  } catch {
    return initialFailure("Your active organization membership could not be verified.");
  }
  if (!roles.some((role) => role === "owner" || role === "admin")) {
    return initialFailure("Only organization owners and admins can create approval delegations.");
  }

  return performApprovalDelegationCreate({
    formData,
    currentSubject: session.user.id,
    resolveDelegateSubject: async (email) => {
      const pageSize = 100;
      const maximumPages = 20;
      let offset = 0;
      let total = 0;

      for (let pageNumber = 0; pageNumber < maximumPages; pageNumber += 1) {
        const page = await auth.api.listMembers({
          headers: requestHeaders,
          query: { organizationId, limit: pageSize, offset },
        });
        const member = page.members.find(
          (candidate) => candidate.user.email.trim().toLowerCase() === email,
        );
        if (member) return member.userId;

        total = page.total;
        offset += page.members.length;
        if (page.members.length === 0 || offset >= total) break;
      }
      return null;
    },
    createDelegation: createApprovalDelegationForActiveOrganization,
    FeatureApiError,
    revalidate: revalidatePath,
  });
}

export async function acceptApprovalDelegationAction(
  _previousState: DashboardActionState,
  formData: FormData,
): Promise<DashboardActionState> {
  return transitionApprovalDelegation(formData, "accept");
}

export async function declineApprovalDelegationAction(
  _previousState: DashboardActionState,
  formData: FormData,
): Promise<DashboardActionState> {
  return transitionApprovalDelegation(formData, "decline");
}

export async function revokeApprovalDelegationAction(
  _previousState: DashboardActionState,
  formData: FormData,
): Promise<DashboardActionState> {
  return transitionApprovalDelegation(formData, "revoke");
}
