export async function waitForPolicyFormHydration(page) {
  await page.waitForFunction(
    () => document.querySelector(".dashboard-approval-policy-form")?.getAttribute("data-hydrated") === "true",
    null,
    { timeout: 30_000 },
  );
}

export async function waitForPolicyFormValues(
  page,
  { requiredApprovals, requestExpiryDays, delegationEnabled },
) {
  await page.waitForFunction(
    ({ expectedApprovals, expectedExpiryDays, expectedDelegation }) => {
      const form = document.querySelector(".dashboard-approval-policy-form");
      const approvalSelect = form?.querySelector('select[name="requiredApprovals"]');
      const expiryInput = form?.querySelector('input[name="requestExpiryDays"]');
      const delegationInput = form?.querySelector('input[name="approvalDelegationEnabled"]');
      return form?.getAttribute("data-required-approvals") === String(expectedApprovals) &&
        form?.getAttribute("data-expiry-days") === String(expectedExpiryDays) &&
        form?.getAttribute("data-delegation-enabled") === String(expectedDelegation) &&
        approvalSelect?.value === String(expectedApprovals) &&
        expiryInput?.value === String(expectedExpiryDays) &&
        delegationInput?.value === String(expectedDelegation);
    },
    {
      expectedApprovals: requiredApprovals,
      expectedExpiryDays: requestExpiryDays,
      expectedDelegation: delegationEnabled,
    },
    { timeout: 30_000 },
  );
}

export async function waitForPolicySaveResult(
  page,
  { requiredApprovals, requestExpiryDays, delegationEnabled },
) {
  await page.waitForFunction(
    ({ expectedApprovals, expectedExpiryDays, expectedDelegation }) => {
      const notice = document.querySelector(".dashboard-approval-policy-form [role='status']")
        ?.textContent?.replace(/\\s+/g, " ").trim() ?? "";
      const delegationLabel = expectedDelegation ? "enabled" : "disabled";
      const expectedPrefix =
        `Approval policy saved. New requests require ${expectedApprovals} independent approval(s), expire after ${expectedExpiryDays} days, and delegation is ${delegationLabel}.`;
      return notice.startsWith(expectedPrefix);
    },
    {
      expectedApprovals: requiredApprovals,
      expectedExpiryDays: requestExpiryDays,
      expectedDelegation: delegationEnabled,
    },
    { timeout: 30_000 },
  );
}
