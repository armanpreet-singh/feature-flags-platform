import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import {
  EvaluationCredentialService,
  hashEvaluationCredential,
} from "./evaluation-credential.service.js";

export interface EvaluationAuthenticatedRequest {
  readonly headers: {
    readonly authorization?: string | readonly string[];
  };
  evaluationEnvironmentId?: string;
  evaluationCredentialRateLimitKey?: string;
}

const EVALUATION_BEARER_PATTERN = /^Bearer[ \t]+(ff_eval_[A-Za-z0-9_-]{43})$/i;

@Injectable()
export class EvaluationCredentialGuard implements CanActivate {
  constructor(private readonly credentials: EvaluationCredentialService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<EvaluationAuthenticatedRequest>();
    const authorization = request.headers.authorization;
    const match = typeof authorization === "string"
      ? EVALUATION_BEARER_PATTERN.exec(authorization)
      : null;
    const token = match?.[1];

    if (!token) {
      throw new UnauthorizedException("A valid evaluation credential is required.");
    }

    const environmentId = await this.credentials.resolveEnvironmentId(token);
    if (!environmentId) {
      throw new UnauthorizedException("A valid evaluation credential is required.");
    }
    request.evaluationEnvironmentId = environmentId;
    request.evaluationCredentialRateLimitKey = hashEvaluationCredential(token);
    return true;
  }
}
