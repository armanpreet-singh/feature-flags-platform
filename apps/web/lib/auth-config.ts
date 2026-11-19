import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { PostgresDialect } from "kysely";
import { Pool } from "pg";

import { loadBetterAuthEnvironment } from "./auth-environment";
import { emailAndPasswordConfiguration } from "./auth-methods";

const environment = loadBetterAuthEnvironment();

const pool = new Pool({
  connectionString: environment.databaseUrl,
  max: 10,
  connectionTimeoutMillis: 5_000,
  idleTimeoutMillis: 30_000,
});

export const auth = betterAuth({
  appName: "Feature Flags Platform",
  baseURL: environment.baseUrl,
  secret: environment.secret,
  trustedOrigins: [environment.baseUrl],
  emailAndPassword: emailAndPasswordConfiguration,
  database: {
    dialect: new PostgresDialect({ pool }),
    type: "postgres",
    // The same explicit schema is used by the Better Auth CLI migrator.
    schemaName: "auth",
  },
  plugins: [
    organization({
      // Organization lifecycle is provisioned by trusted server-side work only.
      allowUserToCreateOrganization: false,
      disableOrganizationDeletion: true,
    }),
    jwt({
      jwks: {
        keyPairConfig: { alg: "EdDSA" },
      },
      jwt: {
        issuer: environment.baseUrl,
        audience: environment.jwtAudience,
        expirationTime: "15m",
        // Keep API tokens to standard JWT claims; the default user object is intentionally excluded.
        definePayload: () => ({}),
      },
    }),
  ],
});
