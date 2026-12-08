import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

/**
 * CI-only helper: the mail sender is stubbed, so this creates the same
 * Better Auth verification JWT from the disposable test secret and exercises
 * the real public verification endpoint. Never use this helper outside CI.
 */
export function createVerificationToken(emailAddress, userId, secret) {
  assert.ok(secret && secret.length >= 32, "BETTER_AUTH_SECRET must be configured for verification tests");
  const issuedAt = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "HS256" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({
    email: emailAddress.toLowerCase(),
    userId,
    iat: issuedAt,
    exp: issuedAt + 60 * 60,
  })).toString("base64url");
  const signingInput = header + "." + payload;
  const signature = createHmac("sha256", secret).update(signingInput).digest("base64url");
  return signingInput + "." + signature;
}

export async function verifyAccountEmail({
  baseUrl,
  email,
  userId,
  secret,
  callbackURL = "/email-verified",
}) {
  const origin = new URL(baseUrl).origin;
  const requestHeaders = {
    origin,
    "content-type": "application/json",
  };
  const sendResponse = await fetch(new URL("/api/auth/send-verification-email", baseUrl), {
    method: "POST",
    headers: requestHeaders,
    body: JSON.stringify({ email, callbackURL }),
  });
  assert.equal(
    sendResponse.status,
    200,
    "Verification resend returned HTTP " + sendResponse.status + "; body intentionally omitted",
  );
  const sendPayload = await sendResponse.json();
  assert.equal(sendPayload.status, true, "Better Auth did not accept the verification request");

  const token = createVerificationToken(email, userId, secret);
  const verificationUrl = new URL("/api/auth/verify-email", baseUrl);
  verificationUrl.searchParams.set("token", token);
  verificationUrl.searchParams.set("callbackURL", callbackURL);
  const verifyResponse = await fetch(verificationUrl, {
    headers: { origin },
    redirect: "manual",
  });
  assert.ok(
    [302, 303, 307, 308].includes(verifyResponse.status),
    "Email verification returned HTTP " + verifyResponse.status + " instead of redirecting",
  );
  const location = verifyResponse.headers.get("location");
  assert.ok(location, "Email verification redirect omitted its destination");
  const destination = new URL(location, baseUrl);
  assert.equal(destination.origin, origin, "Email verification redirected to an external origin");
  assert.equal(destination.pathname, new URL(callbackURL, baseUrl).pathname);
  return destination;
}
