import {
  Body,
  Controller,
  Delete,
  Header,
  InternalServerErrorException,
  NotFoundException,
  Param,
  Post,
  Req,
} from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";

import { type AuthenticatedRequest } from "../auth/bearer-auth.guard.js";
import { RequireOrganizationPermission } from "../organizations/organization-permission.guard.js";
import {
  EVALUATION_CREDENTIAL_ISSUE_RATE_LIMIT,
  EVALUATION_CREDENTIAL_REVOKE_RATE_LIMIT,
} from "../rate-limit/policies.js";
import { EvaluationCredentialService } from "./evaluation-credential.service.js";

@Controller(
  "organizations/:organizationId/projects/:projectId/environments/:environmentId/evaluation-credentials",
)
export class EvaluationCredentialsController {
  constructor(private readonly credentials: EvaluationCredentialService) {}

  @Post()
  @Header("Cache-Control", "no-store")
  @RequireOrganizationPermission("environment:update", EVALUATION_CREDENTIAL_ISSUE_RATE_LIMIT)
  issue(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
    @Param("environmentId") environmentId: string,
    @Body() body: unknown,
  ) {
    return this.credentials.issue(
      this.requirePrincipal(request),
      organizationId,
      projectId,
      environmentId,
      body,
    );
  }

  @Delete(":credentialId")
  @RequireOrganizationPermission("environment:update", EVALUATION_CREDENTIAL_REVOKE_RATE_LIMIT)
  async revoke(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
    @Param("environmentId") environmentId: string,
    @Param("credentialId") credentialId: string,
  ) {
    const revoked = await this.credentials.revoke(
      this.requirePrincipal(request),
      organizationId,
      projectId,
      environmentId,
      credentialId,
    );
    if (!revoked) {
      throw new NotFoundException("Evaluation credential not found.");
    }
    return { revoked: true };
  }

  private requirePrincipal(
    request: AuthenticatedRequest,
  ): ApplicationPrincipal {
    if (
      !request.principal ||
      typeof request.principal.subject !== "string" ||
      request.principal.subject.trim().length === 0
    ) {
      throw new InternalServerErrorException(
        "Authenticated principal was not attached by the guards.",
      );
    }
    return request.principal;
  }
}
