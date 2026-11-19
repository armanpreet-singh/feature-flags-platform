import { Module } from "@nestjs/common";
import { AppController } from "./app.controller.js";
import {
  AUTH_TOKEN_VERIFIER,
  createAuthTokenVerifier,
  type AuthTokenVerifier,
} from "./auth/auth-token-verifier.js";
import { BearerAuthGuard } from "./auth/bearer-auth.guard.js";
import { loadEnvironment } from "./config/environment.js";

@Module({
  controllers: [AppController],
  providers: [
    {
      provide: AUTH_TOKEN_VERIFIER,
      useFactory: (): AuthTokenVerifier => {
        const environment = loadEnvironment();
        return createAuthTokenVerifier(environment);
      },
    },
    BearerAuthGuard,
  ],
})
export class AppModule {}
