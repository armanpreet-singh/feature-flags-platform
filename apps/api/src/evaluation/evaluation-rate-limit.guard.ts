import {
  CanActivate,
  ExecutionContext,
  Injectable,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
} from "@nestjs/common";

import { EvaluationRateLimiter } from "./evaluation-rate-limiter.js";

interface EvaluationRateLimitRequest {
  readonly evaluationCredentialRateLimitKey?: string;
}

interface EvaluationRateLimitResponse {
  header(name: string, value: string): unknown;
}

@Injectable()
export class EvaluationRateLimitGuard implements CanActivate {
  constructor(private readonly rateLimiter: EvaluationRateLimiter) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<EvaluationRateLimitRequest>();
    const credentialKey = request.evaluationCredentialRateLimitKey;

    if (typeof credentialKey !== "string" || credentialKey.length === 0) {
      throw new InternalServerErrorException(
        "Evaluation credential guard did not attach rate-limit scope.",
      );
    }

    const decision = this.rateLimiter.consume(credentialKey);
    if (!decision.allowed) {
      const response = context
        .switchToHttp()
        .getResponse<EvaluationRateLimitResponse>();
      response.header("Retry-After", String(decision.retryAfterSeconds));
      throw new HttpException("Evaluation rate limit exceeded.", HttpStatus.TOO_MANY_REQUESTS);
    }

    return true;
  }
}
