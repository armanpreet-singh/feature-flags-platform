"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  archiveFlagForProject,
  createFlagForProject,
  createProjectForActiveOrganization,
  FeatureApiError,
  updateFlagForProject,
} from "@/lib/feature-api";
import {
  parseFeatureFlagInput,
  parseProjectInput,
} from "@/lib/feature-dashboard-input.mjs";
import {
  performArchiveFlagMutation,
  performUpdateFlagMutation,
} from "@/lib/feature-dashboard-mutations.mjs";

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
  }) as Promise<DashboardActionState>;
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
  }) as DashboardActionState;

  if (result.status === "success") {
    redirect(`/dashboard?projectId=${encodeURIComponent(projectId)}&notice=flag-archived`);
  }

  return result;
}
