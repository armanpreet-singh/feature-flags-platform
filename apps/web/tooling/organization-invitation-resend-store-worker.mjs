import { Pool } from "pg";

import { createOrganizationInvitationResendStore } from "../lib/organization-invitation-resend-store.mjs";

const databaseUrl = process.env.AUTH_DATABASE_URL;
if (!databaseUrl) throw new Error("AUTH_DATABASE_URL is required for the resend-store worker.");

const input = JSON.parse(process.argv[2] ?? "{}");
const delayMs = Number(input.simulateProviderDelayMs ?? 0);
if (!Number.isSafeInteger(delayMs) || delayMs < 0 || delayMs > 10_000) {
  throw new RangeError("simulateProviderDelayMs must be an integer from 0 through 10000.");
}

const pool = new Pool({
  connectionString: databaseUrl,
  max: 1,
  connectionTimeoutMillis: 5_000,
  statement_timeout: 5_000,
});
const store = createOrganizationInvitationResendStore(pool);

try {
  const claim = await store.claimGeneration({
    organizationId: input.organizationId,
    invitationId: input.invitationId,
    generationAt: new Date(input.generationAt),
    generationDigest: input.generationDigest,
    requesterId: input.requesterId,
    nextExpiresAt: new Date(input.nextExpiresAt),
    authorize: async () => {},
  });
  let providerAcceptance = null;
  if (claim.kind === "acquired") {
    // Simulate outbound provider I/O after claimGeneration has committed and
    // released the invitation row lock. The parent integration test cancels
    // the invitation while this delay is in progress.
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    providerAcceptance = await store.markProviderAccepted({
      outboxId: claim.outboxId,
      leaseToken: claim.leaseToken,
    });
  }
  process.stdout.write(JSON.stringify({ claim, providerAcceptance }) + "\n");
} finally {
  await pool.end();
}
