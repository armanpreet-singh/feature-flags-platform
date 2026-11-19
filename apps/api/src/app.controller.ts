import {
  Controller,
  Get,
  InternalServerErrorException,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";
import {
  BearerAuthGuard,
  type AuthenticatedRequest,
} from "./auth/bearer-auth.guard.js";

@Controller()
export class AppController {
  @Get("health")
  getHealth(): { status: "ok" } {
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
