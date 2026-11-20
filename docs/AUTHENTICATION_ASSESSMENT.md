# Authentication Provider Assessment

> **Current implementation status (2026-11-20):** This file preserves the original dated Clerk-vs-Better-Auth comparison. Better Auth 1.7.25 is selected and implemented for email/password, sessions, JWT/JWKS, canonical organizations/members and verified organization invitations. ORG-006 adds a server-side Resend adapter for invitation and email-verification messages; delivery is disabled until deployment configures `RESEND_API_KEY` and a verified `RESEND_FROM_EMAIL`. Invitation acceptance requires the invited account's email to be verified. Global sign-up verification, password recovery and organization/project administration UI remain outstanding. See [DEC-031](DECISIONS.md#dec-031--use-better-auths-canonical-invitation-flow-with-verified-recipient-acceptance-and-guarded-email-delivery) for the implemented behavior.

Last reviewed: 2026-11-19  
Chunk: AUTH-001 — Inspect current authentication requirements and integration options  
Status: AUTH-001 assessment and AUTH-002 selection complete; AUTH-003 through AUTH-008 and ORG-001 are implemented. **Better Auth is the selected provider.** Clerk is not installed. ORG-001 merged as PR #14 / `c91844788a75cb5a93854b2525cba2e479d008d0`; final PR CI [#44580513369](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44580513369) and post-merge main CI [#44581217975](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44581217975) passed. Email delivery, account recovery, custom organization management and tenant authorization remain incomplete.

## 1. Scope and current application

The project specification permits exactly one provider: Clerk or Better Auth. It requires registration/login, session management, protected routes, user profile, organization membership, invitations, RBAC and tenant isolation. This assessment does not implement any of those features.

The current repository has:
- A Next.js 16.4.6 App Router web application in `apps/web`.
- A separately runnable NestJS 12.5.1 API using the Fastify adapter in `apps/api`.
- A local PostgreSQL 18.7 development service.
- No Prisma schema/client/migrations or API database connection. Better Auth owns its auth-schema migration and has email/password pages, a web session resolver, a JWT verifier, pinned migration/check commands, and a live PostgreSQL account-flow test in CI. Transactional email and API route authorization remain unimplemented; the persistent developer database is migrated explicitly by its operator.

The web and API are separate processes. The chosen design therefore needs both a Next.js sign-in/session integration and a supported way for the API to establish a trusted principal from each request. Organization membership must be checked server-side. A request-supplied organization ID is a selector, not proof of access.

## 2. Executive comparison

| Area | Clerk | Better Auth |
|---|---|---|
| Operating model | Hosted identity service with application SDKs and dashboard | Open-source authentication framework hosted with our application |
| Next.js App Router | First-party `@clerk/nextjs`, provider, `proxy.ts` / `clerkMiddleware()`, server-side `auth()` | First-party Next.js route-handler integration using `toNextJsHandler()`; React client and server-side session APIs |
| Separate NestJS/Fastify API | First-party Clerk backend verification and a documented Fastify integration example; Nest still needs a guard/provider wrapper | JWT plugin issues tokens and exposes JWKS; API can verify with `jose`. No dedicated first-party NestJS integration guide was found in the reviewed docs |
| Organization management | Hosted organizations, memberships, active organization, invitations, roles and permissions | Organization plugin stores organization, member, invitation and optional organization-role records in the app database |
| Custom RBAC | Custom roles/permissions available; production custom roles require Clerk's B2B Authentication add-on. System permissions are not in session claims | Static and dynamic access control; dynamic roles/permissions are persisted in the auth database |
| Data ownership | User and organization identity live in Clerk; app data keeps external IDs and its own domain constraints | Users, sessions and organization-plugin records are stored in the application's configured database |
| Email operations | Managed provider workflows and dashboard configuration | Application supplies transactional email delivery for verification and password reset |
| Main advantage | Fastest managed integration and less authentication infrastructure to operate | Data ownership, database-backed organization records and custom-role flexibility |
| Main cost/trade-off | SaaS dependency, vendor coupling and production feature-plan/add-on constraints | More application-owned work: schema/migrations, email delivery, UI, JWT/JWKS integration and operations |

## 3. Clerk assessment

### Next.js integration

Clerk's App Router integration is direct: install its Next.js SDK, add `ClerkProvider`, configure `clerkMiddleware()` in a root `proxy.ts` file for Next.js 16, and use the server-side `auth()` helper in Server Components, Route Handlers and Server Actions. The `auth()` helper exposes the user/session context and a token getter. For the API hosted on a separate origin, the browser can send the session JWT in an `Authorization: Bearer` header.

### NestJS/Fastify API verification

Clerk provides `authenticateRequest()` and `verifyToken()` through its backend SDK. Verification can use Clerk's JWKS/public key or the secret key. The verifier supports audience and authorized-party restrictions; Clerk specifically recommends setting `authorizedParties` to reduce CSRF risk. Clerk's documentation also includes a first-party `@clerk/fastify` request example, which aligns well with the Fastify adapter already used by Nest. The Nest integration would still need to wrap that verification in a Nest guard or equivalent request-principal boundary; the Fastify example is not a Nest module.

The web app can call `getToken()` and pass the token to the API. The token includes the active organization context when one is selected. Clerk documents that the active organization is session-specific and that the browser session cookie is a singleton across tabs; for background/API requests in a multi-tenant UI, explicitly obtaining and forwarding the appropriate token is safer than assuming a cookie represents the intended organization in every tab.

### Organizations and RBAC

Clerk Organizations support users belonging to multiple organizations, active organization context, invitations, roles and permissions. This maps closely to the B2B product. A material constraint is that custom organization roles in production require the B2B Authentication add-on. Clerk also states that system permissions are not included in session claims; server-side authorization requiring permissions in token claims should use custom permissions, or the application should perform its own permission lookup.

The application would still own projects, environments, flags, relationships and domain-specific authorization. It should map the external Clerk organization ID to its own organization/domain record and enforce tenant scope for every database operation. It must not assume that a valid Clerk session alone authorizes access to any project.

### Trade-offs

Clerk substantially reduces work for sign-in, session lifecycle, organization administration and hosted identity operations. The trade-off is that identity and memberships are managed by an external service; our database needs stable external identifiers and the application must handle synchronization/webhook or reconciliation needs where local records depend on provider-side changes. Custom role requirements also need a pricing/plan check before relying on the feature in production.

## 4. Better Auth assessment

### Next.js integration and sessions

Better Auth's Next.js integration mounts its handler at `/api/auth/[...all]` using `toNextJsHandler(auth)`. It provides a React client for sign-up/sign-in actions and session hooks, while server components and server actions can call `auth.api.getSession()` with the request headers. Its default session model is cookie-based and stores session records in the configured database.

This fits the existing App Router, but Better Auth is a framework/library that we operate rather than a hosted identity service. We would own the user-facing registration, login, profile and recovery UI using its client APIs.

### Separate API token verification

The Better Auth JWT plugin is explicitly intended for services that cannot use the primary session cookie. It provides a token endpoint and a JWKS endpoint. The client plugin can request a JWT for an external API; the NestJS API can verify that token with `jose` and the remote JWKS, checking the expected issuer and audience. The documentation recommends refreshing the JWKS when a token presents an unknown key ID (`kid`).

This creates a clean split for the current repository:
1. Next.js hosts the Better Auth handler and owns browser cookie/session interactions.
2. Next.js obtains a short-lived API JWT and sends it as a bearer token to NestJS.
3. NestJS verifies signature, issuer, audience and expiry using the configured JWKS source, then constructs a trusted application principal.
4. NestJS still checks organization membership, resource ownership and project/environment permissions against authoritative application data.

The JWT plugin documentation says its default JWT payload contains the whole user object. The later setup must define an explicit, minimal claim allowlist; it must not copy all user fields or sensitive metadata into API tokens.

### Organizations, invitations and RBAC

The Organization plugin provides organization, member and invitation records, membership operations, role/access-control support and optional organization-specific roles. Dynamic Access Control can persist custom roles and permissions in the database. This aligns well with a platform that expects organization membership and fine-grained RBAC to evolve with its own domain.

The plugin's schema includes organization and membership records. The later database design must avoid creating a second competing source of truth for the same organization or membership. Prefer a deliberate mapping where the auth organization's ID is the stable key for the domain organization/projects, and clearly decide whether Better Auth's organization tables or dedicated domain records own each relationship.

### Database and operations

Better Auth can use PostgreSQL directly and documents a Prisma adapter. Its current Prisma adapter guide uses Prisma 7 and notes that Prisma 8 is not supported by that adapter yet; the exact Prisma version must be rechecked when the persistence chunk is approved. The auth schema is generated from the active configuration/plugins and must be migrated deliberately alongside application tables.

Better Auth requires the application to provide transactional email delivery for email verification and password-reset flows. This is a manageable integration, but it is still operational work: provider credentials, templates, delivery errors and local test strategy need to be specified. Better Auth also shifts responsibility for security updates, session/database operations, recovery flows and auth UI to this repository.

### Trade-offs

Better Auth gives us direct control of identity and organization records, makes custom roles part of our database-backed domain, and avoids a mandatory hosted identity dependency. The cost is more implementation and operational responsibility. The external API JWT/JWKS path is documented and framework-neutral, but the Nest guard, issuer/audience configuration, key refresh behavior and end-to-end token flow must be implemented and tested by us.

## 5. Provider selection

**Selected provider: Better Auth.** The user approved the AUTH-001 recommendation in AUTH-002. Clerk remains the documented alternative but is not installed or configured.

The choice prioritizes ownership of user/session/organization data in PostgreSQL, the built-in Organization plugin for later membership/RBAC work and a JWKS-backed JWT path for the separate NestJS API. The implementation is intentionally staged rather than claiming that the provider setup completes authentication.

## 6. AUTH-002 initial implementation

- Pinned `better-auth@1.7.25` in `apps/web`. Its earlier 1.7.26 release was inside this repository's pnpm minimum-release-age window, so the project kept its supply-chain policy intact and pinned the older release. The root pnpm override pins `better-call@1.4.5` to a compatible patch outside the same age window.
- Mounted Better Auth's documented Next.js route handler at `apps/web/app/api/auth/[...all]/route.ts`, exposing GET and POST on the Node.js runtime.
- Added a server-only auth instance using `pg.Pool` and Kysely's `PostgresDialect`. Better Auth is configured to use PostgreSQL schema `auth`; its tables have **not** been generated or migrated yet.
- Enabled the Better Auth JWT/JWKS plugin for the separate API. The issuer is the configured web origin, audience is an explicit `AUTH_JWT_AUDIENCE`, token expiry is 15 minutes, and `definePayload` excludes the full default user object. Standard JWT claims remain. At the AUTH-002 milestone neither API verifier nor route guard existed; AUTH-004 subsequently added the standalone verifier and AUTH-007 connected it to the NestJS guard.
- Added typed server-side validation for `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `AUTH_DATABASE_URL` and `AUTH_JWT_AUDIENCE`; validation errors identify invalid variable names without printing supplied values. The production origin must use HTTPS.
- Added `apps/web/.env.example` and CI-only test configuration. No real provider credentials or populated environment files were committed.

**Deliberately deferred:** database schema generation/migration, sign-up/sign-in UI or client SDK, allowed login methods, mandatory email verification, transactional email provider, NestJS JWKS/token verification and guards, Organization plugin and tenant authorization. These require their own approved chunks and design decisions.

The database boundary is explicit: Better Auth records belong in `auth`; future domain tables are expected to remain in `public` and continue to use the agreed Prisma persistence path unless a later evidence-based decision changes it. The application must not enable the Organization plugin until canonical ownership/mapping of organizations and memberships is decided.
## 7. AUTH-003 minimal application-principal integration

- Added the type-only `@feature-flags/contracts` workspace package with the provider-neutral `ApplicationPrincipal` contract.
- The required `subject` is the Better Auth user ID. Optional email, display name and email-verification state are profile context only and must not be used for authorization.
- `apps/web/lib/principal-mapping.ts` maps only the allowlisted Better Auth user fields into the shared contract; plugin extensions, role-like data and organization IDs are not copied.
- `apps/web/lib/current-principal.ts` is server-only. It obtains the current Next.js request headers, calls `auth.api.getSession` to validate the cookie-backed Better Auth session, and returns either the mapped principal or `null`.
- This resolver is the web cookie-session path only. AUTH-004 separately implements API JWT verification through the configured Better Auth JWKS and derives the same `subject` from the verified `sub` claim. Because AUTH-002 deliberately excludes profile fields from API JWTs, the API principal contains only `subject`.
- No application user table, organization/membership record, Better Auth schema or migration was added. No sign-in UI, API guard or authorization behavior was added.
## 8. AUTH-004 API JWT verification boundary

- Added `apps/api/src/auth/auth-token-verifier.ts` using direct dependency `jose@6.2.17` and Better Auth's same-origin `/api/auth/jwks` endpoint.
- Pinned Better Auth JWT signing to EdDSA. The verifier rejects unsupported algorithms and missing/empty `kid`, verifies the signature, exact configured issuer and audience, expiry, and required `sub`/`exp`/`iat` claims.
- Remote JWKS keys are cached for ten minutes. An unknown key ID triggers refresh subject to a 30-second cooldown; the fetch timeout is five seconds.
- Only the cryptographically verified `sub` is mapped to `ApplicationPrincipal.subject`. Email, profile, role and organization claims are deliberately ignored.
- Added typed API configuration for `AUTH_JWT_ISSUER`, `AUTH_JWT_AUDIENCE` and `AUTH_JWKS_URL`, with same-origin/path validation and production HTTPS requirements.
- Added focused positive/negative token and environment tests and included them in permanent CI.
- AUTH-003 deliberately stopped at the provider-neutral contract and web session resolver. It did not add a NestJS guard; AUTH-007 later implements API bearer-token extraction, principal injection and protected-route tests.
- Better Auth schema migration, login UI, transactional email, organizations and tenant authorization remain incomplete.

## 9. AUTH-005 email/password entry points

- Added the Better Auth React client at `apps/web/lib/auth-client.ts` and a shared form component at `apps/web/components/auth-form.tsx`.
- Added `/sign-up` and `/sign-in` pages plus home-page account links. Forms call Better Auth's `signUp.email` and `signIn.email` client APIs through the existing Next.js `/api/auth/[...all]` handler.
- Enabled `emailAndPassword` on the server with a 12-character minimum and 128-character maximum. Browser-side validation also checks name, email length, password confirmation and required values.
- Set `autoSignIn: false` to use Better Auth's generic sign-up response behavior for already-registered email addresses, and keep failure messages generic rather than showing raw provider/server errors.
- Email verification remains disabled because no transactional email provider or verification sender has been selected. This must be revisited before public/production release.
- AUTH-006 adds a CLI-loadable copy of the existing Better Auth configuration and pins the migration CLI to `auth@1.7.25`, matching the runtime. The `auth:migrate` command applies the built-in Kysely schema to PostgreSQL schema `auth`; `auth:check-schema` validates the configured live schema without modifying it. This uses Better Auth’s own migration definitions, including the active JWT/JWKS plugin schema, rather than a separately maintained SQL snapshot.
- CI provisions disposable PostgreSQL 18.7, applies the migration, runs the read-only schema check, then performs actual registration, user/session persistence checks, sign-in, cookie-session retrieval, JWT/JWKS issuance and token verification with the existing API verifier. PR #10 CI [#44559838199](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44559838199) passed all workflow steps.
- CI does not mutate a developer’s persistent Compose database. Local operators must explicitly run `pnpm --filter @feature-flags/web auth:migrate` and `pnpm --filter @feature-flags/web auth:check-schema` against their configured `AUTH_DATABASE_URL` before expecting local account operations to work.
- At the AUTH-006 milestone, no NestJS guard, API route protection, organization plugin/flow or tenant authorization had yet been added. AUTH-007 subsequently implements the bearer guard and first protected route, as documented below.

## 10. AUTH-006 schema migration and live account integration

- Extracted the Better Auth instance into `apps/web/lib/auth-config.ts`, with `apps/web/lib/auth.ts` remaining the server-only runtime entry point. This lets the CLI load exactly the same configuration as the application.
- Added scripts pinned to the matching Better Auth release: `auth:migrate` invokes `auth@1.7.25 migrate`; `auth:check-schema` invokes the read-only `auth@1.7.25 check schema`. The configured `database.schemaName: "auth"` scopes both CLI migration and application queries to the dedicated schema.
- The built-in Kysely PostgreSQL migrator is the schema source of truth. It provisions core email/password tables and the active JWT plugin `jwks` table; no independent SQL migration snapshot is maintained.
- Persistent CI now runs a disposable PostgreSQL 18.7 service. It applies the migration, validates schema, and executes the actual sign-up, sign-in, cookie session and JWT/JWKS flow. The API's existing EdDSA verifier fetches the test JWKS and verifies the issued token; the resulting principal contains only the verified subject.
- PR #10 was squash-merged as `509412c651b3d63caa6af5806e08c121ce637158`; final PR CI [#44559838199](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44559838199) passed the complete workflow.
- The CI database is ephemeral. The persistent developer Compose database is not migrated automatically; local operators must run the two scripts above after configuring `AUTH_DATABASE_URL` and granting the role permission to create schema `auth`.
- AUTH-007 subsequently adds the NestJS/Fastify `BearerAuthGuard` and protects GET `/auth/me`; see the following section. No email sender, mandatory email verification, organization plugin or tenant authorization is included.
## 11. AUTH-007 API bearer guard and first protected route

- Added a NestJS injection token and factory for the existing AUTH-004 verifier, constructed from the validated API issuer, audience and JWKS configuration.
- Added `BearerAuthGuard` for HTTP routes. It accepts a single `Authorization: Bearer <JWT>` value, calls the existing verifier, and attaches the provider-neutral principal only after verification succeeds. Missing/malformed credentials and rejected tokens return generic HTTP 401 responses; token material and JOSE/JWKS internals are not exposed.
- Protected GET `/auth/me`; it returns only `{ subject }`. GET `/health` deliberately remains public.
- PR #12 CI [#44566585069](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44566585069) passed. The HTTP integration test starts the real NestJS/Fastify application and serves a deterministic EdDSA JWKS fixture. It tests missing/malformed authorization, valid signed token, malformed JWT, expired token, wrong issuer, wrong audience and unknown key ID. Existing verifier tests cover JWKS key refresh/rotation.
- This is an identity boundary only. It does not validate organization membership, roles, permissions, project/environment ownership or tenant scope. Those checks are mandatory before exposing management operations.

## 12. AUTH-008 profile and cookie-session lifecycle

- Added `sessionToApplicationPrincipal()` as the explicit boundary for an optional, already-validated Better Auth session. An absent session maps to `null`; a present session maps only subject, email, display name and email-verification status. Provider extensions such as role, organization ID and permissions are excluded.
- Added a protected Next.js server-rendered `/profile` route. It calls the server-only `getCurrentPrincipal()`, redirects signed-out requests to `/sign-in`, and renders only allowlisted profile details; session tokens and provider-specific account records are not exposed.
- Added a browser sign-out control using the Better Auth React client. It disables while pending, displays a generic error if sign-out fails, and navigates to sign-in after success. The homepage links to the profile route.
- Final PR #13 CI [#44573729636](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44573729636) and post-merge `main` CI [#44574122347](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44574122347) passed. PR #13 was squash-merged as `f7d7e1a22122fb20b0af7e9050f739f5478013e4`. The disposable-PostgreSQL integration starts the real Next.js app and verifies anonymous profile redirection, authenticated profile HTML, sign-out, deletion of the persisted session row, and redirection when the old cookie is reused. Strict typechecks, focused web/API auth tests, production builds, HTTP smoke and Compose validation all passed.
- This is the current browser session only. It does not add account editing, multi-device session management, password recovery, transactional email, mandatory email verification, organization-management UI/services, RBAC or tenant authorization.

## 13. ORG-001 canonical organization and membership ownership

- Enabled Better Auth 1.7.25's Organization plugin in the same server-side `auth-config.ts` used by the runtime and pinned CLI. The plugin tables `auth.organization` and `auth.member` are the canonical organization and membership records; its `auth.invitation` table is part of the installed plugin schema, but invitation delivery/flows are not implemented.
- `auth.member.userId` is a foreign key to `auth.user.id`. That user ID is unchanged from the authentication identity and equals `ApplicationPrincipal.subject`; no second application-user table, organization mirror or membership mapping table is created.
- The default plugin schema has a global unique organization slug and foreign-key references from member to organization and user. The pinned release does not define a composite unique user/organization membership key, so ORG-001 adds `UNIQUE ("organizationId", "userId")` and a separate `userId` lookup index as an app-owned SQL migration.
- Public self-service organization creation is disabled and organization deletion is disabled until trusted lifecycle services and authorization are implemented. The session's active organization field is a selection hint only; it is not proof of membership. The API JWT remains subject-only.
- The Better Auth plugin's built-in organization endpoints are mounted, but no custom product-domain management UI/service, invitation delivery, teams, dynamic organization-role access control, RBAC guards or tenant query enforcement are added. CI confirms self-service create returns 403 and deletion returns 404 without removing the row. Final PR CI [#44580513369](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44580513369) and post-merge main CI [#44581217975](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44581217975) passed. These remain separate future chunks. A valid principal must be matched against a canonical membership row before resource access is granted.
- The local operator must run `auth:migrate`, `auth:apply-organization-constraints`, then `auth:check-schema` against the configured local `AUTH_DATABASE_URL`. CI applies these only to its disposable PostgreSQL instance.

## 14. Security and tenancy rules whichever provider is selected

- Verify every API bearer token cryptographically and validate issuer, audience, expiry and key/algorithm expectations. Reject missing, malformed, expired and wrong-audience tokens.
- Do not trust decoded-but-unverified JWT claims or a client-supplied organization ID.
- Convert verified identity into a small, typed principal at the API boundary. Keep provider-specific details out of domain services.
- For every management request, validate organization membership and authorize the requested project/environment against authoritative records. A valid identity is not by itself authorization.
- Keep application-specific role/permission decisions explicit and test cross-tenant denial paths. Do not rely solely on UI route protection.
- Keep management credentials, API session credentials and future SDK evaluation credentials in separate trust domains.
- Keep JWT claims minimal; never put secrets or sensitive profile data in them.
- Store provider keys only in server-side environment/secret facilities. Keep real credentials out of Git and browser bundles.
- Define token rotation, JWKS cache refresh, session revocation, account deletion and organization lifecycle behavior in the implementation/design chunks.

## 15. Questions to resolve before later authentication chunks

1. Should social login, passkeys or MFA be added after the initial email/password flow?
2. Which transactional email provider will be configured so email verification and password recovery can be enabled before production?
3. Which transactional email provider and local development strategy will be used?
4. Resolved in ORG-001: Better Auth Organization records are canonical in `auth`; product-domain resources will reference their organization IDs rather than mirror organizations or membership.
5. Which roles/permissions are required initially (for example owner/admin/member) and which are project-specific application permissions?
6. What are the required session lifetime, refresh, revocation and API token expiry semantics?
7. Which production origin will host the auth/JWKS endpoint, and how will the API reach it securely?
## 16. Official documentation reviewed

### Clerk
- [Next.js App Router quickstart](https://clerk.com/docs/nextjs/getting-started/quickstart)
- [App Router `auth()` reference](https://clerk.com/docs/nextjs/reference/app-router/auth)
- [Backend `authenticateRequest()` reference](https://clerk.com/docs/reference/backend/authenticate-request)
- [Manual JWT verification](https://clerk.com/docs/guides/sessions/manual-jwt-verification)
- [Session token claims and organization context](https://clerk.com/docs/guides/sessions/session-tokens)
- [Organizations overview](https://clerk.com/docs/guides/organizations/overview)
- [Organization roles and permissions](https://clerk.com/docs/guides/organizations/control-access/roles-and-permissions)

### Better Auth
- [Next.js integration](https://better-auth.com/docs/integrations/next)
- [Session management](https://better-auth.com/docs/concepts/session-management)
- [JWT and JWKS plugin](https://better-auth.com/docs/plugins/jwt)
- [Organization plugin and dynamic access control](https://better-auth.com/docs/plugins/organization)
- [PostgreSQL adapter](https://better-auth.com/docs/adapters/postgresql)
- [Prisma adapter](https://better-auth.com/docs/adapters/prisma)
- [Email verification and password reset](https://better-auth.com/docs/concepts/email)

Official documentation was checked on 2026-11-19 and integration/compatibility details were rechecked during AUTH-002 before dependency pinning and implementation.
