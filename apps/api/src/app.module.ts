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
import { FeatureFlagService } from "./flags/feature-flag.service.js";
import { EnvironmentsController } from "./environments/environments.controller.js";
import { EvaluationService } from "./evaluation/evaluation.service.js";
import { FeatureFlagsController } from "./flags/feature-flags.controller.js";
import { PrismaService } from "./prisma/prisma.service.js";
import { ProjectService } from "./projects/project.service.js";
import { ProjectsController } from "./projects/projects.controller.js";
import { MembershipAuthorizationService } from "./organizations/membership-authorization.service.js";
import { OrganizationPermissionGuard } from "./organizations/organization-permission.guard.js";

@Module({
  controllers: [AppController, ProjectsController, EnvironmentsController, FeatureFlagsController],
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
    EvaluationService,
    FeatureFlagService,
    MembershipAuthorizationService,
    OrganizationPermissionGuard,
  ],
})
export class AppModule {}
