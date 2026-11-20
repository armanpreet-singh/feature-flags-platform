import { Module } from "@nestjs/common";
import { AppController } from "./app.controller.js";
import {
  AUTH_TOKEN_VERIFIER,
  createAuthTokenVerifier,
  type AuthTokenVerifier,
} from "./auth/auth-token-verifier.js";
import { BearerAuthGuard } from "./auth/bearer-auth.guard.js";
import { loadEnvironment } from "./config/environment.js";
import { EnvironmentService } from "./environments/environment.service.js";
import { PrismaService } from "./prisma/prisma.service.js";
import { ProjectService } from "./projects/project.service.js";
import { MembershipAuthorizationService } from "./organizations/membership-authorization.service.js";
import { OrganizationPermissionGuard } from "./organizations/organization-permission.guard.js";

@Module({
  controllers: [AppController],
  providers: [
    {
      provide: AUTH_TOKEN_VERIFIER,
      useFactory: (): AuthTokenVerifier => {
        const environment = loadEnvironment();
        return createAuthTokenVerifier(environment);
      },
    },
    BearerAuthGuard,
    PrismaService,
    ProjectService,
    EnvironmentService,
    MembershipAuthorizationService,
    OrganizationPermissionGuard,
  ],
})
export class AppModule {}
