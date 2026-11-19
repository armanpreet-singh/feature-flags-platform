import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";
import {
  AUTH_TOKEN_VERIFIER,
  type AuthTokenVerifier,
} from "./auth-token-verifier.js";

export interface AuthenticatedRequest {
  readonly headers: {
    readonly authorization?: string | readonly string[];
  };
  principal?: ApplicationPrincipal;
}

@Injectable()
export class BearerAuthGuard implements CanActivate {
  constructor(
    @Inject(AUTH_TOKEN_VERIFIER)
    private readonly verifyToken: AuthTokenVerifier,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request =
      context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authorization = request.headers.authorization;

    if (typeof authorization !== "string") {
      throw new UnauthorizedException("A bearer token is required.");
    }

    const match = /^Bearer[ \t]+([^\s,]+)$/i.exec(authorization);
    const token = match?.[1];

    if (!token) {
      throw new UnauthorizedException("A bearer token is required.");
    }

    try {
      // The verifier performs signature and registered-claim validation.
      // No request principal is attached until verification has completed.
      request.principal = await this.verifyToken(token);
      return true;
    } catch {
      // Do not expose JOSE/JWKS details or token material in HTTP responses.
      throw new UnauthorizedException("The bearer token is invalid.");
    }
  }
}
