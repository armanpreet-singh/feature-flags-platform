/**
 * @typedef {{ success: true; data: { name: string; slug: string } } |
 *   { success: false; message: string }} OrganizationInputResult
 */

/**
 * Generate a stable URL-safe organization slug suggestion from a name.
 * @param {string} value
 */
export function slugifyOrganizationName(value) {
  return value
    .normalize("NFKD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
}

/**
 * Validate the exact public organization-create payload. Identity and
 * ownership fields are deliberately rejected rather than ignored.
 * @param {unknown} value
 * @returns {OrganizationInputResult}
 */
export function parseOrganizationInput(value) {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return { success: false, message: "Enter an organization name and slug." };
  }

  const record = /** @type {Record<string, unknown>} */ (value);
  const keys = Object.keys(record);
  if (
    keys.length !== 2 ||
    !keys.includes("name") ||
    !keys.includes("slug")
  ) {
    return {
      success: false,
      message: "Only organization name and slug may be supplied.",
    };
  }

  if (typeof record.name !== "string" || typeof record.slug !== "string") {
    return { success: false, message: "Organization name and slug are required." };
  }

  const name = record.name.trim().replace(/\\s+/g, " ");
  const slug = record.slug.trim();

  if (
    name.length < 2 ||
    name.length > 100 ||
    /[\\u0000-\\u001f\\u007f]/.test(name)
  ) {
    return {
      success: false,
      message: "Organization name must be between 2 and 100 valid characters.",
    };
  }

  if (
    slug.length < 3 ||
    slug.length > 50 ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
  ) {
    return {
      success: false,
      message: "Slug must be 3–50 lowercase letters, numbers, or single hyphens.",
    };
  }

  return { success: true, data: { name, slug } };
}
