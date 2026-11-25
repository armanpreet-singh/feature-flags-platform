import {
  Controller,
  Get,
  InternalServerErrorException,
  ServiceUnavailableException,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";
import {
  BearerAuthGuard,
  type AuthenticatedRequest,
} from "./auth/bearer-auth.guard.js";
import { PrismaService } from "./prisma/prisma.service.js";

@Controller()
export class AppController {
  constructor(private readonly prisma: PrismaService) {}
  @Get("health")
  getHealth(): { status: "ok" } {
    // Liveness deliberately does not depend on external services such as PostgreSQL.
    return { status: "ok" };
  }

  @Get("health/ready")
  async getReadiness(): Promise<{ status: "ok" }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      // Do not expose connection strings, hostnames, credentials or Prisma errors.
      throw new ServiceUnavailableException({ status: "error" });
    }

    return { status: "ok" };
  }

  @Get("auth/me")
  @UseGuards(BearerAuthGuard)
  getCurrentPrincipal(
    @Req() request: AuthenticatedRequest,
  ): ApplicationPrincipal {
    if (!request.principal) {
      throw new InternalServerErrorException(
        "Authenticated principal was not attached by the guard.",
      );
    }

    return request.principal;
  }
}
