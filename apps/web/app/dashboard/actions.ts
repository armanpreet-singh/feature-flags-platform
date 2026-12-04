"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  approveApprovalRequestForActiveOrganization,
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

