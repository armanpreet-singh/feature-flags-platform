/**
 * @typedef {{ success: true; data: { name: string; slug: string } } |
 *   { success: false; message: string }} ProjectInputResult
 */

/**
 * @typedef {{ success: true; data: { key: string; name: string; description: string | null } } |
 *   { success: false; message: string }} FeatureFlagInputResult
 */

/** @param {string} value */
export function slugifyProjectName(value) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63)
    .replace(/-+$/g, "");
}

/**
 * Validate the exact public project-create payload. Organization ownership
 * always comes from the authenticated API principal and route context.
 * @param {unknown} value
 * @returns {ProjectInputResult}
 */
export function parseProjectInput(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { success: false, message: "Enter a project name and slug." };
  }

  const record = /** @type {Record<string, unknown>} */ (value);
  const keys = Object.keys(record);
  if (keys.length !== 2 || !keys.includes("name") || !keys.includes("slug")) {
    return {
      success: false,
      message: "Only project name and slug may be supplied.",
    };
  }

  if (typeof record.name !== "string" || typeof record.slug !== "string") {
    return { success: false, message: "Project name and slug are required." };
  }

  const name = record.name.trim().replace(/\s+/g, " ");
  const slug = record.slug.trim().toLowerCase();

  if (
    name.length < 1 ||
    name.length > 120 ||
    /[\u0000-\u001f\u007f]/.test(name)
  ) {
    return {
      success: false,
      message: "Project name must be between 1 and 120 valid characters.",
    };
  }

  if (
    slug.length < 1 ||
    slug.length > 63 ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
  ) {
    return {
      success: false,
      message: "Slug must use lowercase letters, numbers and single hyphens.",
    };
  }

  return { success: true, data: { name, slug } };
}

/**
 * Validate the strict public feature-flag create payload.
 * @param {unknown} value
 * @returns {FeatureFlagInputResult}
 */
export function parseFeatureFlagInput(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {
      success: false,
      message: "Enter a feature flag key and name.",
    };
  }

  const record = /** @type {Record<string, unknown>} */ (value);
  const keys = Object.keys(record);
  if (
    keys.some((key) => !["key", "name", "description"].includes(key)) ||
    !keys.includes("key") ||
    !keys.includes("name")
  ) {
    return {
      success: false,
      message: "Only flag key, name and description may be supplied.",
    };
  }

  if (typeof record.key !== "string" || typeof record.name !== "string") {
    return {
      success: false,
      message: "Feature flag key and name are required.",
    };
  }

  const key = record.key.trim().toLowerCase();
  const name = record.name.trim().replace(/\s+/g, " ");
  const rawDescription = record.description ?? "";
  if (typeof rawDescription !== "string") {
    return {
      success: false,
      message: "Feature flag description must be text.",
    };
  }
  const description = rawDescription.trim();

  if (
    key.length < 1 ||
    key.length > 63 ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key)
  ) {
    return {
      success: false,
      message: "Key must use lowercase letters, numbers and single hyphens.",
    };
  }

  if (
    name.length < 1 ||
    name.length > 120 ||
    /[\u0000-\u001f\u007f]/.test(name)
  ) {
    return {
      success: false,
      message: "Flag name must be between 1 and 120 valid characters.",
    };
  }

  if (description.length > 2_000) {
    return {
      success: false,
      message: "Description must be 2,000 characters or fewer.",
    };
  }

  return {
    success: true,
    data: { key, name, description: description || null },
  };
}


/**
 * @typedef {{ success: true; data: { name?: string; description?: string | null } } |
 *   { success: false; message: string }} FeatureFlagUpdateInputResult
 */

/**
 * Validate the strict feature-flag metadata update payload.
 * The flag key and ownership identifiers are immutable and cannot be supplied.
 * @param {unknown} value
 * @returns {FeatureFlagUpdateInputResult}
 */
export function parseFeatureFlagUpdateInput(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {
      success: false,
      message: "Enter a flag name or description to update.",
    };
  }

  const record = /** @type {Record<string, unknown>} */ (value);
  const keys = Object.keys(record);
  if (
    keys.length === 0 ||
    keys.some((key) => !["name", "description"].includes(key))
  ) {
    return {
      success: false,
      message: "Only flag name and description may be updated.",
    };
  }

  /** @type {{ name?: string; description?: string | null }} */
  const data = {};

  if (Object.hasOwn(record, "name")) {
    if (typeof record.name !== "string") {
      return { success: false, message: "Flag name must be text." };
    }
    const name = record.name.trim().replace(/\s+/g, " ");
    if (
      name.length < 1 ||
      name.length > 120 ||
      /[\u0000-\u001f\u007f]/.test(name)
    ) {
      return {
        success: false,
        message: "Flag name must be between 1 and 120 valid characters.",
      };
    }
    data.name = name;
  }

  if (Object.hasOwn(record, "description")) {
    if (record.description !== null && typeof record.description !== "string") {
      return { success: false, message: "Flag description must be text." };
    }
    const description =
      typeof record.description === "string" ? record.description.trim() : "";
    if (description.length > 2_000) {
      return {
        success: false,
        message: "Description must be 2,000 characters or fewer.",
      };
    }
    if (/[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f]/.test(description)) {
      return {
        success: false,
        message: "Description contains invalid control characters.",
      };
    }
    data.description = description || null;
  }

  return { success: true, data };
}
