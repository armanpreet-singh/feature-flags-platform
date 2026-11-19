import "dotenv/config";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter } from "@nestjs/platform-fastify";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

import { AppModule } from "../dist/app.module.js";

test("NestJS/Fastify protects GET /auth/me with the verified bearer principal", async (t) => {
  const keyPair = await generateKeyPair("EdDSA");
  const publicJwk = {
    ...(await exportJWK(keyPair.publicKey)),
    kid: "auth-guard-test-key",
    alg: "EdDSA",
    use: "sig",
    key_ops: ["verify"],
  };
  let jwksRequests = 0;

  const jwksServer = createServer((request, response) => {
    if (request.method !== "GET" || request.url !== "/api/auth/jwks") {
      response.writeHead(404).end();
      return;
    }

    jwksRequests += 1;
    response.writeHead(200, {
      "content-type": "application/json",
      "cache-control": "public, max-age=600",
    });
    response.end(JSON.stringify({ keys: [publicJwk] }));
  });

  let app;
  try {
    await new Promise((resolve, reject) => {
      jwksServer.once("error", reject);
      jwksServer.listen(0, "127.0.0.1", resolve);
    });

    const jwksAddress = jwksServer.address();
    assert.ok(jwksAddress && typeof jwksAddress === "object");
    const authOrigin = `http://127.0.0.1:${jwksAddress.port}`;

    process.env.NODE_ENV = "test";
    process.env.AUTH_JWT_ISSUER = authOrigin;
    process.env.AUTH_JWT_AUDIENCE = "feature-flags-api";
    process.env.AUTH_JWKS_URL = `${authOrigin}/api/auth/jwks`;

    app = await NestFactory.create(
      AppModule,
      new FastifyAdapter({ logger: false }),
      { logger: false },
    );
    await app.listen(0, "127.0.0.1");
    const apiOrigin = await app.getUrl();

    async function issueToken({
      kid = "auth-guard-test-key",
      issuer = authOrigin,
      audience = "feature-flags-api",
      subject = "better-auth-user-123",
      expiration = Math.floor(Date.now() / 1000) + 300,
      signingKey = keyPair.privateKey,
    } = {}) {
      return new SignJWT({})
        .setProtectedHeader({ alg: "EdDSA", kid })
        .setIssuer(issuer)
        .setAudience(audience)
        .setSubject(subject)
        .setIssuedAt()
        .setExpirationTime(expiration)
        .sign(signingKey);
    }

    const requestPrincipal = (authorization) =>
      fetch(`${apiOrigin}/auth/me`, {
        headers: authorization === undefined ? {} : { authorization },
      });

    await t.test("keeps the health route public", async () => {
      const response = await fetch(`${apiOrigin}/health`);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { status: "ok" });
    });

    await t.test("rejects missing, unsupported and malformed authorization headers", async () => {
      for (const authorization of [
        undefined,
        "Basic dXNlcjpwYXNz",
        "Bearer",
        "Bearer token with-spaces",
        "Bearer token, Bearer other-token",
      ]) {
        const response = await requestPrincipal(authorization);
        assert.equal(response.status, 401, String(authorization));
      }
    });

    await t.test("accepts a valid signed Better Auth-shaped EdDSA JWT and returns only subject", async () => {
      const token = await issueToken();
      const response = await requestPrincipal(`Bearer ${token}`);

      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        subject: "better-auth-user-123",
      });
      assert.equal(jwksRequests, 1);
    });

    await t.test("rejects malformed, expired, wrong-issuer, wrong-audience and unknown-key tokens", async () => {
      const now = Math.floor(Date.now() / 1000);
      const invalidTokens = [
        "not-a-jwt",
        await issueToken({ expiration: now - 60 }),
        await issueToken({ issuer: "https://wrong-issuer.example" }),
        await issueToken({ audience: "another-api" }),
        await issueToken({ kid: "unknown-key-id" }),
      ];

      for (const token of invalidTokens) {
        const response = await requestPrincipal(`Bearer ${token}`);
        assert.equal(response.status, 401);
        const body = await response.json();
        assert.equal(body.message, "The bearer token is invalid.");
        assert.equal(JSON.stringify(body).includes(token), false);
      }
    });
  } finally {
    if (app) await app.close();
    await new Promise((resolve) => jwksServer.close(resolve));
  }
});
