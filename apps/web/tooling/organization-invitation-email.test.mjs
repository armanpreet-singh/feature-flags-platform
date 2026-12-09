import assert from "node:assert/strict";
import test from "node:test";

import {
  createOrganizationInvitationEmailSender,
  createVerificationEmailSender,
} from "../lib/organization-invitation-email.ts";

const configuration = {
  baseUrl: "https://flags.example.test",
  invitationEmailMode: "resend",
  resendApiKey: "re_ci-only-secret",
  resendFromEmail: "Feature Flags <invites@example.test>",
};

const invitation = {
  id: "invite_01H_TEST-id",
  role: "member",
  email: "invitee@example.test",
  organization: { name: 'R&D <Acme> "North"' },
  invitation: { expiresAt: new Date("2026-12-01T12:00:00.000Z") },
  inviter: {
    user: { name: "Owner <script>alert(1)</script>", email: "owner@example.test" },
  },
};

test("sends a Resend invitation with a fixed safe acceptance URL and idempotency key", async () => {
  let request;
  let canceled = false;
  const sender = createOrganizationInvitationEmailSender({
    configuration,
    cancelInvitation: async () => {
      canceled = true;
      return true;
    },
    fetchImplementation: async (url, init) => {
      request = { url, init };
      return new Response(JSON.stringify({ id: "email_test" }), { status: 200 });
    },
  });

  await sender(invitation);

  assert.equal(request.url, "https://api.resend.com/emails");
  assert.equal(request.init.method, "POST");
  assert.equal(request.init.headers.authorization, "Bearer re_ci-only-secret");
  assert.equal(
    request.init.headers["idempotency-key"],
    "organization-invitation/" + invitation.id,
  );
  const body = JSON.parse(request.init.body);
  assert.deepEqual(body.to, ["invitee@example.test"]);
  assert.equal(body.from, configuration.resendFromEmail);
  assert.ok(body.text.includes("https://flags.example.test/accept-invitation?invitationId="));
  assert.equal(body.html.includes("<script>"), false);
  assert.match(body.html, /&lt;script&gt;/);
  assert.equal(canceled, false);
});

test("cancels the pending invitation when Resend returns a failure", async () => {
  let canceledId;
  const sender = createOrganizationInvitationEmailSender({
    configuration,
    cancelInvitation: async (id) => {
      canceledId = id;
      return true;
    },
    fetchImplementation: async () => new Response("provider details are private", { status: 503 }),
  });

  await assert.rejects(
    () => sender(invitation),
    /delivery failed; the pending invitation was canceled/i,
  );
  assert.equal(canceledId, invitation.id);
});

test("cancels and fails closed when invitation delivery is disabled", async () => {
  let canceledId;
  const sender = createOrganizationInvitationEmailSender({
    configuration: { ...configuration, invitationEmailMode: "disabled" },
    cancelInvitation: async (id) => {
      canceledId = id;
      return true;
    },
    fetchImplementation: async () => {
      throw new Error("Fetch must not be called when email delivery is disabled.");
    },
  });

  await assert.rejects(
    () => sender(invitation),
    /delivery failed; the pending invitation was canceled/i,
  );
  assert.equal(canceledId, invitation.id);
});

test("reports when failed delivery cannot be confirmed canceled", async () => {
  const sender = createOrganizationInvitationEmailSender({
    configuration,
    cancelInvitation: async () => false,
    fetchImplementation: async () => new Response(null, { status: 429 }),
  });

  await assert.rejects(
    () => sender(invitation),
    /cancellation could not be confirmed/i,
  );
});

test("stub mode is deterministic and does not call the provider", async () => {
  const sender = createOrganizationInvitationEmailSender({
    configuration: { ...configuration, invitationEmailMode: "stub" },
    cancelInvitation: async () => {
      throw new Error("Cancellation must not be called on successful stub delivery.");
    },
    fetchImplementation: async () => {
      throw new Error("Provider must not be called in stub mode.");
    },
  });

  await sender(invitation);
});


test("resend delivery failure preserves the existing pending invitation", async () => {
  let cancelCalled = false;
  let request;
  const sender = createOrganizationInvitationEmailSender({
    configuration,
    failureMode: "preserve",
    cancelInvitation: async () => {
      cancelCalled = true;
      return true;
    },
    fetchImplementation: async (url, init) => {
      request = { url, init };
      return new Response("private provider error", { status: 503 });
    },
  });

  await assert.rejects(
    () => sender({
      ...invitation,
      idempotencyKey: "organization-invitation-resend/test-generation",
    }),
    /pending invitation remains unchanged/i,
  );
  assert.equal(cancelCalled, false);
  assert.equal(
    request.init.headers["idempotency-key"],
    "organization-invitation-resend/test-generation",
  );
  assert.equal(request.init.body.includes("private provider error"), false);
});

test("preserve-mode leaves the invitation unchanged when the provider request aborts", async () => {
  let cancelCalled = false;
  const sender = createOrganizationInvitationEmailSender({
    configuration,
    failureMode: "preserve",
    cancelInvitation: async () => {
      cancelCalled = true;
      return true;
    },
    fetchImplementation: async () => {
      throw new DOMException("The provider request timed out.", "TimeoutError");
    },
  });

  await assert.rejects(
    () => sender({
      ...invitation,
      idempotencyKey: "organization-invitation-resend/timeout-generation",
    }),
    /pending invitation remains unchanged/i,
  );
  assert.equal(cancelCalled, false);
});

test("repeated resend calls in one generation reuse the provider idempotency key", async () => {
  const keys = [];
  const sender = createOrganizationInvitationEmailSender({
    configuration,
    failureMode: "preserve",
    fetchImplementation: async (_url, init) => {
      keys.push(init.headers["idempotency-key"]);
      return new Response(JSON.stringify({ id: "email_resend_test" }), { status: 200 });
    },
  });
  const resendData = {
    ...invitation,
    idempotencyKey: "organization-invitation-resend/same-generation",
  };

  await sender(resendData);
  await sender(resendData);
  assert.deepEqual(keys, [
    "organization-invitation-resend/same-generation",
    "organization-invitation-resend/same-generation",
  ]);
});

test("sends an email-verification link through Resend with a stable idempotency key", async () => {
  let request;
  const sender = createVerificationEmailSender({
    configuration,
    fetchImplementation: async (url, init) => {
      request = { url, init };
      return new Response(JSON.stringify({ id: "verification_email_test" }), { status: 200 });
    },
  });

  await sender({
    user: {
      id: "user_test_01",
      name: "Invitee <script>alert(1)</script>",
      email: "invitee@example.test",
    },
    url: "https://flags.example.test/api/auth/verify-email?token=ci-token&callbackURL=%2Faccept-invitation",
    token: "ci-signed-verification-token",
  });

  assert.equal(request.url, "https://api.resend.com/emails");
  assert.equal(request.init.headers.authorization, "Bearer re_ci-only-secret");
  assert.match(request.init.headers["idempotency-key"], /^email-verification\/user_test_01\/[a-f0-9]{64}$/);
  const body = JSON.parse(request.init.body);
  assert.deepEqual(body.to, ["invitee@example.test"]);
  assert.equal(body.from, configuration.resendFromEmail);
  assert.ok(body.text.includes("https://flags.example.test/api/auth/verify-email?token=ci-token"));
  assert.equal(body.html.includes("<script>"), false);
  assert.ok(body.html.includes("&lt;script&gt;"));
});

test("fails closed when verification email delivery is disabled", async () => {
  const sender = createVerificationEmailSender({
    configuration: { ...configuration, invitationEmailMode: "disabled" },
    fetchImplementation: async () => {
      throw new Error("The provider must not be called in disabled mode.");
    },
  });

  await assert.rejects(
    () =>
      sender({
        user: { id: "user_test_02", email: "invitee@example.test" },
        url: "https://flags.example.test/api/auth/verify-email?token=x",
        token: "token",
      }),
    /not configured/i,
  );
});

test("stub verification delivery does not call an external provider", async () => {
  const sender = createVerificationEmailSender({
    configuration: { ...configuration, invitationEmailMode: "stub" },
    fetchImplementation: async () => {
      throw new Error("The provider must not be called in stub mode.");
    },
  });

  await sender({
    user: { id: "user_test_03", email: "invitee@example.test" },
    url: "https://flags.example.test/api/auth/verify-email?token=x",
    token: "token",
  });
});
