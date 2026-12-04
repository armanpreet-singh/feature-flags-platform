"use server";

import { revalidatePath } from "next/cache";

import {
  archiveFlagForProject,
  createFlagForProject,
  createProjectForActiveOrganization,
  FeatureApiError,
  updateFlagForProject,
} from "@/lib/feature-api";
import {
  parseFeatureFlagInput,
  parseFeatureFlagUpdateInput,
  parseProjectInput,
} from "@/lib/feature-dashboard-input.mjs";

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
  const parsed = parseFeatureFlagUpdateInput({
    name: formData.get("name"),
    description: formData.get("description"),
  });

  if (!parsed.success) return initialFailure(parsed.message);

  try {
    await updateFlagForProject(projectId, flagId, {
      name: parsed.data.name ?? "",
      description: parsed.data.description ?? null,
    });
    revalidatePath("/dashboard");
    return {
      status: "success",
      message: "Feature flag details updated.",
      resourceId: flagId,
    };
  } catch (error) {
    return initialFailure(
      error instanceof FeatureApiError && error.status === 403
        ? "Only organization owners and admins can update feature flag details."
        : error instanceof FeatureApiError
          ? error.message
          : "The feature flag details could not be updated. Try again.",
    );
  }
}

export async function archiveFlagAction(
  projectId: string,
  flagId: string,
  _previousState: DashboardActionState,
  _formData: FormData,
): Promise<DashboardActionState> {
  try {
    await archiveFlagForProject(projectId, flagId);
    revalidatePath("/dashboard");
    return {
      status: "success",
      message: "Feature flag archived.",
      resourceId: flagId,
    };
  } catch (error) {
    return initialFailure(
      error instanceof FeatureApiError && error.status === 403
        ? "Only organization owners and admins can archive feature flags."
        : error instanceof FeatureApiError
          ? error.message
          : "The feature flag could not be archived. Try again.",
    );
  }
}
