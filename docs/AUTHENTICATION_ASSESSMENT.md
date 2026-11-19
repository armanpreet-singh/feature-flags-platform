# Authentication Provider Assessment

Last reviewed: 2026-11-19  
Chunk: AUTH-001 — Inspect current authentication requirements and integration options  
Status: Assessment complete. **Better Auth is recommended provisionally; neither provider is selected or installed.** AUTH-002 requires separate user approval.

## 1. Scope and current application

The project specification permits exactly one provider: Clerk or Better Auth. It requires registration/login, session management, protected routes, user profile, organization membership, invitations, RBAC and tenant isolation. This assessment does not implement any of those features.

The current repository has:
- A Next.js 16.4.6 App Router web application in `apps/web`.
- A separately runnable NestJS 12.5.1 API using the Fastify adapter in `apps/api`.
- A local PostgreSQL 18.7 development service.
- No Prisma schema/client/migrations, database connection, user model, authentication route, provider dependency, credential or session validation.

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

## 5. Recommendation for this repository

**Provisional recommendation: use Better Auth, subject to explicit approval in AUTH-002.**

Reasons:
1. The product's domain centers on organizations, memberships, invitations, projects and custom tenant-scoped permissions. Better Auth's organization plugin persists organization/member/invitation data and supports database-backed dynamic roles.
2. PostgreSQL already exists locally and Prisma is the accepted target. Better Auth documents PostgreSQL and Prisma integration, so identity/organization data can be designed with the same relational persistence boundary rather than making Clerk the second source of tenant identity.
3. The web/API split is compatible with Better Auth's JWT plugin: Next.js handles the browser session; the API validates a signed bearer JWT through JWKS without having to share the browser cookie or call the auth server for every request.
4. The application is intended to be a serious full-stack engineering project. The additional responsibility for auth UI, email delivery, migrations and API verification is proportionate to the value of owning the identity/data boundary.

Clerk remains the stronger alternative if the overriding priority is reducing authentication implementation/operations, using managed sign-in and organization administration, and accepting its hosted data model and production feature plan. Its first-party Next.js and Fastify integrations are particularly attractive for this exact app stack.

This is a recommendation, not a final selection. No package, provider config, auth route, schema, secret or runtime behavior has been changed. AUTH-002 should begin only after the user explicitly approves Better Auth or chooses Clerk.

## 6. Security and tenancy rules whichever provider is selected

- Verify every API bearer token cryptographically and validate issuer, audience, expiry and key/algorithm expectations. Reject missing, malformed, expired and wrong-audience tokens.
- Do not trust decoded-but-unverified JWT claims or a client-supplied organization ID.
- Convert verified identity into a small, typed principal at the API boundary. Keep provider-specific details out of domain services.
- For every management request, validate organization membership and authorize the requested project/environment against authoritative records. A valid identity is not by itself authorization.
- Keep application-specific role/permission decisions explicit and test cross-tenant denial paths. Do not rely solely on UI route protection.
- Keep management credentials, API session credentials and future SDK evaluation credentials in separate trust domains.
- Keep JWT claims minimal; never put secrets or sensitive profile data in them.
- Store provider keys only in server-side environment/secret facilities. Keep real credentials out of Git and browser bundles.
- Define token rotation, JWKS cache refresh, session revocation, account deletion and organization lifecycle behavior in the implementation/design chunks.

## 7. Questions to resolve before implementation

1. Is Better Auth approved, or does the user prefer the managed Clerk option?
2. Which sign-in methods are required for the first milestone (email/password, social login, passkeys or MFA)?
3. Must email verification be mandatory before an account can access the dashboard?
4. Which transactional email provider and local development strategy will be used?
5. Are organizations and memberships the same canonical entities used by the product domain, or is a mapping table needed?
6. Which roles/permissions are required initially (for example owner/admin/member) and which are project-specific application permissions?
7. What are the required session lifetime, refresh, revocation and API token expiry semantics?
8. Which production origin will host the auth/JWKS endpoint, and how will the API reach it securely?

## 8. Official documentation reviewed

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

Documentation checked on 2026-11-19. Recheck these integration and compatibility details during AUTH-002 before pinning dependencies or making implementation decisions.
