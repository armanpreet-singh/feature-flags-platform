/**
 * Wait for the Next.js organization route refresh caused by setActive().
 * An RSC response is preferred; a full document response is accepted as the
 * browser fallback when a development-server stream cannot be recovered.
 *
 * @param {import("playwright").Page} page
 * @param {URL} baseUrl
 */
export function waitForOrganizationRouteRefresh(page, baseUrl) {
  return page.waitForResponse((response) => {
    const url = new URL(response.url());
    const request = response.request();
    return url.origin === baseUrl.origin &&
      url.pathname === "/organizations" &&
      request.method() === "GET" &&
      (url.searchParams.has("_rsc") || request.resourceType() === "document");
  }, { timeout: 60_000 });
}

/**
 * Poll Better Auth's canonical session endpoint until the active organization
 * is persisted. Transient non-OK responses and propagation lag are retried.
 *
 * @param {import("playwright").Page} page
 * @param {string} expectedOrganizationId
 */
export async function waitForActiveOrganizationSession(page, expectedOrganizationId) {
  await page.waitForFunction(
    async (expectedId) => {
      try {
        const response = await fetch("/api/auth/get-session", { credentials: "include" });
        if (!response.ok) return false;
        const session = await response.json();
        return session?.session?.activeOrganizationId === expectedId;
      } catch {
        return false;
      }
    },
    expectedOrganizationId,
    { timeout: 60_000, polling: 250 },
  );
}
