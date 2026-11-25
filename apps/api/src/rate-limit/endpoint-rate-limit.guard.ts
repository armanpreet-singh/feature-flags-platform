import { createHash } from "node:crypto";
import {
  applyDecorators,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  SetMetadata,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";
import { Reflector } from "@nestjs/core";

import { EvaluationRateLimiter } from "../evaluation/evaluation-rate-limiter.js";

export const ENDPOINT_RATE_LIMIT_METADATA = "feature-flags:endpoint-rate-limit";

export interface EndpointRateLimitPolicy {
  readonly scope: string;
  readonly identity: "evaluationCredential" | "managementPrincipal";
  readonly maxRequests: number;
  readonly windowMs: number;
}

interface EndpointRateLimitRequest {
  readonly evaluationCredentialRateLimitKey?: string;
  readonly principal?: ApplicationPrincipal;
}

interface EndpointRateLimitResponse {
  header(name: string, value: string): unknown;
}

@Injectable()
export class EndpointRateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly rateLimiter: EvaluationRateLimiter,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const policy = this.reflector.getAllAndOverride<EndpointRateLimitPolicy>(
      ENDPOINT_RATE_LIMIT_METADATA,
      [context.getHandler(), context.getClass()],
    );
    if (!policy) return true;

    const request = context.switchToHttp().getRequest<EndpointRateLimitRequest>();
    let identity: string;
    if (policy.identity === "evaluationCredential") {
      const digest = request.evaluationCredentialRateLimitKey;
      if (typeof digest !== "string" || digest.length === 0) {
        throw new InternalServerErrorException(
          "Evaluation credential guard did not attach rate-limit scope.",
        );
      }
      identity = digest;
    } else {
      const subject = request.principal?.subject;
      if (typeof subject !== "string" || subject.length === 0 || subject.trim() !== subject) {
        throw new UnauthorizedException("A verified bearer principal is required.");
      }
      identity = createHash("sha256")
        .update("feature-flags:management-rate-limit:v1\\0", "utf8")
        .update(subject, "utf8")
        .digest("hex");
    }

    const decision = this.rateLimiter.consumeScoped(
      policy.scope, identity, policy.maxRequests, policy.windowMs,
    );
    if (!decision.allowed) {
      const response = context.switchToHttp().getResponse<EndpointRateLimitResponse>();
      response.header("Retry-After", String(decision.retryAfterSeconds));
      throw new HttpException("Endpoint rate limit exceeded.", HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}

export function LimitEndpoint(policy: EndpointRateLimitPolicy): MethodDecorator {
  return applyDecorators(
    SetMetadata(ENDPOINT_RATE_LIMIT_METADATA, policy),
    UseGuards(EndpointRateLimitGuard),
  );
}
