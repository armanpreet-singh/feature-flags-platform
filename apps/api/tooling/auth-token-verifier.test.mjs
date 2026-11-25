import assert from "node:assert/strict";
import test from "node:test";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

import {
  createAuthTokenVerifier,
  InvalidBearerTokenError,
} from "../src/auth/auth-token-verifier.ts";

const configuration = {
  authJwksUrl: "http://127.0.0.1:3000/api/auth/jwks",
  authJwtIssuer: "http://127.0.0.1:3000",
  authJwtAudience: "feature-flags-api",
};

const firstKeyPair = await generateKeyPair("EdDSA");
const secondKeyPair = await generateKeyPair("EdDSA");

async function publicJwk(keyPair, kid) {
  return {
    ...(await exportJWK(keyPair.publicKey)),
    kid,
    alg: "EdDSA",
    use: "sig",
    key_ops: ["verify"],
  };
}

const firstJwk = await publicJwk(firstKeyPair, "key-1");
const secondJwk = await publicJwk(secondKeyPair, "key-2");

function createVerifier(keys = [firstJwk]) {
  let activeKeys = keys;
  let fetchCount = 0;

  const verifier = createAuthTokenVerifier(configuration, {
    jwksCooldownDurationMs: 0,
    fetchJwks: async () => {
      fetchCount += 1;
      return new Response(JSON.stringify({ keys: activeKeys }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  });

  return {
    verifier,
    setKeys(nextKeys) {
      activeKeys = nextKeys;
    },
    getFetchCount() {
      return fetchCount;
    },
  };
}

async function signToken({
  keyPair = firstKeyPair,
  kid = "key-1",
  subject = "ba_user_123",
  issuer = configuration.authJwtIssuer,
  audience = configuration.authJwtAudience,
  expiration = Math.floor(Date.now() / 1000) + 300,
  issuedAt = Math.floor(Date.now() / 1000),
  algorithm = "EdDSA",
  claims = {},
  includeKid = true,
} = {}) {
  const protectedHeader = includeKid
    ? { alg: algorithm, kid }
    : { alg: algorithm };
  let builder = new SignJWT(claims).setProtectedHeader(protectedHeader);

  if (issuer !== undefined) builder = builder.setIssuer(issuer);
  if (audience !== undefined) builder = builder.setAudience(audience);
  if (subject !== null) builder = builder.setSubject(subject);

  return builder
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiration)
    .sign(keyPair.privateKey);
}

test("maps verified JWT sub to only the shared principal subject", async () => {
  const { verifier } = createVerifier();
  const token = await signToken({
    claims: {
      email: "untrusted-profile@example.com",
      role: "admin",
      organizationId: "org_should_not_be_copied",
    },
  });

  assert.deepEqual(await verifier(token), { subject: "ba_user_123" });
});

test("rejects malformed tokens and headers without the required EdDSA kid", async () => {
  const { verifier } = createVerifier();

  await assert.rejects(() => verifier("not-a-jwt"), InvalidBearerTokenError);
  const tokenWithoutKid = await signToken({ includeKid: false });
  await assert.rejects(
    () => verifier(tokenWithoutKid),
    InvalidBearerTokenError,
  );
});

test("rejects algorithms other than EdDSA", async () => {
  const { verifier } = createVerifier();
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256", kid: "key-1" })
    .setIssuer(configuration.authJwtIssuer)
    .setAudience(configuration.authJwtAudience)
    .setSubject("ba_user_123")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(new TextEncoder().encode("test-secret-that-is-not-an-ed25519-key"));

  await assert.rejects(() => verifier(token), InvalidBearerTokenError);
});

test("rejects tokens with invalid signatures", async () => {
  const { verifier } = createVerifier();
  const token = await signToken({ keyPair: secondKeyPair });

  await assert.rejects(() => verifier(token));
});

test("rejects wrong issuers and audiences", async () => {
  const { verifier } = createVerifier();

  await assert.rejects(async () =>
    verifier(await signToken({ issuer: "https://wrong-issuer.example" })),
  );
  await assert.rejects(async () =>
    verifier(await signToken({ audience: "another-api" })),
  );
});

test("rejects expired tokens and tokens without a subject", async () => {
  const { verifier } = createVerifier();

  await assert.rejects(async () =>
    verifier(await signToken({ expiration: Math.floor(Date.now() / 1000) - 60 })),
  );
  await assert.rejects(async () =>
    verifier(await signToken({ subject: null })),
  );
});

test("rejects a management JWT older than 15 minutes even when its expiry is still in the future", async () => {
  const { verifier } = createVerifier();
  const now = Math.floor(Date.now() / 1000);
  const staleButUnexpired = await signToken({
    issuedAt: now - 16 * 60,
    expiration: now + 60,
  });

  await assert.rejects(() => verifier(staleButUnexpired));
});

test("refreshes remote JWKS when an unknown kid appears after key rotation", async () => {
  const state = createVerifier([firstJwk]);

  await state.verifier(await signToken());
  assert.equal(state.getFetchCount(), 1);

  state.setKeys([firstJwk, secondJwk]);
  const rotatedToken = await signToken({
    keyPair: secondKeyPair,
    kid: "key-2",
    subject: "ba_user_after_rotation",
  });

  assert.deepEqual(await state.verifier(rotatedToken), {
    subject: "ba_user_after_rotation",
  });
  assert.equal(state.getFetchCount(), 2);
});
