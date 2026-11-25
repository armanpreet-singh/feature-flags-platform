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

const READINESS_PROBE_TIMEOUT_MS = 1_000;
const READINESS_SUCCESS_CACHE_MS = 1_000;
const READINESS_FAILURE_CACHE_MS = 250;

interface ReadinessRequest {
  log: {
    warn(message: string): void;
  };
}

@Controller()
export class AppController {
  private readinessProbe: Promise<boolean> | undefined;
  private readinessCache:
    | { ready: boolean; expiresAt: number }
    | undefined;
  private lastReadinessStatus: boolean | undefined;

  constructor(private readonly prisma: PrismaService) {}

  @Get("health")
  getHealth(): { status: "ok" } {
    // Liveness deliberately does not depend on external services such as PostgreSQL.
    return { status: "ok" };
  }

  @Get("health/ready")
  async getReadiness(
    @Req() request: ReadinessRequest,
  ): Promise<{ status: "ok" }> {
    const ready = await this.probeDatabaseReadiness();

    if (!ready) {
      if (this.lastReadinessStatus !== false) {
        request.log.warn("Database readiness probe failed");
      }
      this.lastReadinessStatus = false;
      throw new ServiceUnavailableException({ status: "error" });
    }

    this.lastReadinessStatus = true;
    return { status: "ok" };
  }

  private async probeDatabaseReadiness(): Promise<boolean> {
    const now = Date.now();
    if (this.readinessCache && this.readinessCache.expiresAt > now) {
      return this.readinessCache.ready;
    }

    // Coalesce concurrent probes. A timed-out query stays shared until it
    // settles, so repeated public requests cannot create an unbounded query fan-out.
    if (!this.readinessProbe) {
      this.readinessProbe = this.prisma.$queryRaw`SELECT 1`
        .then(() => true)
        .catch(() => false)
        .finally(() => {
          this.readinessProbe = undefined;
        });
    }

    const probe = this.readinessProbe;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const ready = await Promise.race([
      probe,
      new Promise<false>((resolve) => {
        timeout = setTimeout(
          () => resolve(false),
          READINESS_PROBE_TIMEOUT_MS,
        );
      }),
    ]);

    if (timeout) clearTimeout(timeout);
    this.readinessCache = {
      ready,
      expiresAt:
        Date.now() +
        (ready ? READINESS_SUCCESS_CACHE_MS : READINESS_FAILURE_CACHE_MS),
    };
    return ready;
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
