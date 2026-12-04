import { Module } from "@nestjs/common";
import { AnalyticsAggregationService } from "./analytics/analytics-aggregation.service.js";
import { AnalyticsEventsController } from "./analytics/analytics-events.controller.js";
import { AnalyticsIngestionService } from "./analytics/analytics-ingestion.service.js";
import { AnalyticsStatsController } from "./analytics/analytics-stats.controller.js";
import { AnalyticsStatsService } from "./analytics/analytics-stats.service.js";
import { ExperimentReportingController } from "./analytics/experiment-reporting.controller.js";
import { ExperimentReportingService } from "./analytics/experiment-reporting.service.js";
import { AppController } from "./app.controller.js";
import {
  AUTH_TOKEN_VERIFIER,
  createAuthTokenVerifier,
  type AuthTokenVerifier,
} from "./auth/auth-token-verifier.js";
import { BearerAuthGuard } from "./auth/bearer-auth.guard.js";
import { loadEnvironment } from "./config/environment.js";
import { EnvironmentService } from "./environments/environment.service.js";
import { AuditService } from "./audit/audit.service.js";
import { ApprovalService } from "./approvals/approval.service.js";
import { ApprovalDelegationService } from "./approvals/approval-delegation.service.js";
import { ApprovalDelegationsController } from "./approvals/approval-delegations.controller.js";
import { ApprovalExpiryScheduler } from "./approvals/approval-expiry-scheduler.service.js";
import { ApprovalsController } from "./approvals/approvals.controller.js";
import { AuditEventsController } from "./audit/audit-events.controller.js";
import { AuditEventsService } from "./audit/audit-events.service.js";
import { FeatureFlagService } from "./flags/feature-flag.service.js";
import { EnvironmentsController } from "./environments/environments.controller.js";
import { EvaluationService } from "./evaluation/evaluation.service.js";
import { EvaluationCredentialService } from "./evaluation/evaluation-credential.service.js";
import { EvaluationCredentialGuard } from "./evaluation/evaluation-credential.guard.js";
import { EvaluationController } from "./evaluation/evaluation.controller.js";
import { EvaluationEventStreamService } from "./evaluation/evaluation-event-stream.service.js";
import { EvaluationEventsController } from "./evaluation/evaluation-events.controller.js";
import { EvaluationRateLimiter } from "./evaluation/evaluation-rate-limiter.js";
import { EvaluationRateLimitGuard } from "./evaluation/evaluation-rate-limit.guard.js";
import { EvaluationCredentialsController } from "./evaluation/evaluation-credentials.controller.js";
import { FeatureFlagsController } from "./flags/feature-flags.controller.js";
import { PrismaService } from "./prisma/prisma.service.js";
import { ProjectService } from "./projects/project.service.js";
import { ProjectsController } from "./projects/projects.controller.js";
import { EndpointRateLimitGuard } from "./rate-limit/endpoint-rate-limit.guard.js";
import { MembershipAuthorizationService } from "./organizations/membership-authorization.service.js";
import { OrganizationPermissionGuard } from "./organizations/organization-permission.guard.js";

@Module({
  controllers: [
    AppController,
    AuditEventsController,
    ApprovalsController,
    ApprovalDelegationsController,
    AnalyticsEventsController,
    AnalyticsStatsController,
    ExperimentReportingController,
    ProjectsController,
    EnvironmentsController,
    FeatureFlagsController,
    EvaluationController,
    EvaluationEventsController,
    EvaluationCredentialsController,
  ],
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
    AuditService,
    ApprovalService,
    ApprovalDelegationService,
    ApprovalExpiryScheduler,
    AuditEventsService,
    AnalyticsIngestionService,
    AnalyticsAggregationService,
    AnalyticsStatsService,
    ExperimentReportingService,
    ProjectService,
    EnvironmentService,
    EvaluationService,
    EvaluationCredentialService,
    EvaluationCredentialGuard,
    EvaluationEventStreamService,
    EvaluationRateLimiter,
    EvaluationRateLimitGuard,
    EndpointRateLimitGuard,
    FeatureFlagService,
    MembershipAuthorizationService,
    OrganizationPermissionGuard,
  ],
})
export class AppModule {}
