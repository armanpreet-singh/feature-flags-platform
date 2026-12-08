import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import { createPasswordResetEmailSender } from "../lib/password-reset-email.ts";

const configuration = {
  baseUrl: "https://app.example.test",
  invitationEmailMode: "resend",
  resendApiKey: "re_ci-only-secret",
  resendFromEmail: "Feature Flags <no-reply@example.test>",
};

const reset = {
  user: { id: "user_ci_123", email: "person@example.test" },
  url: "https://app.example.test/reset-password?token=reset-token&source=email",
  token: "reset-token",
};

test("disabled and stub delivery do not make provider requests", async () => {
  for (const mode of ["disabled", "stub"]) {
    let calls = 0;
    const send = createPasswordResetEmailSender({
      configuration: { ...configuration, invitationEmailMode: mode },
      fetchImplementation: async () => {
        calls += 1;
        throw new Error("unexpected provider request");
      },
    });
    await send(reset);
    assert.equal(calls, 0);
  }
});

test("Resend receives a same-origin link with a token-digest idempotency key", async () => {
  let request;
  const send = createPasswordResetEmailSender({
    configuration,
    fetchImplementation: async (url, options) => {
      request = { url, options };
      return { ok: true, status: 202 };
    },
  });

  await send(reset);
  assert.equal(request.url, "https://api.resend.com/emails");
  assert.equal(request.options.method, "POST");
  assert.equal(request.options.headers.authorization, "Bearer re_ci-only-secret");
  assert.equal(
    request.options.headers["idempotency-key"],
    "password-reset/user_ci_123/" + createHash("sha256").update(reset.token).digest("hex"),
  );
  assert.equal(request.options.headers["idempotency-key"].includes(reset.token), false);

  const body = JSON.parse(request.options.body);
  assert.deepEqual(body.to, ["person@example.test"]);
  assert.equal(body.from, configuration.resendFromEmail);
  assert.match(body.text, /https:\/\/app\.example\.test\/reset-password/);
  assert.match(body.html, /&amp;source=email/);
  assert.equal(body.text.includes(reset.token), true, "The delivered one-time link must contain its reset token");
  assert.ok(request.options.signal instanceof AbortSignal);
});

test("rejects reset URLs outside the configured application origin", async () => {
  let calls = 0;
  const send = createPasswordResetEmailSender({
    configuration,
    fetchImplementation: async () => {
      calls += 1;
      return { ok: true, status: 202 };
    },
  });

  await assert.rejects(
    () => send({ ...reset, url: "https://attacker.example/reset-password?token=secret" }),
    /trusted same-origin URL/i,
  );
  assert.equal(calls, 0);
});

test("provider failures do not return provider response or token details", async () => {
  const send = createPasswordResetEmailSender({
    configuration,
    fetchImplementation: async () => ({
      ok: false,
      status: 502,
      text: async () => "provider response contains sensitive material",
    }),
  });

  await assert.rejects(
    () => send(reset),
    (error) => {
      assert.equal(error.message, "Password reset email provider rejected the request.");
      assert.equal(error.message.includes(reset.token), false);
      return true;
    },
  );
});
