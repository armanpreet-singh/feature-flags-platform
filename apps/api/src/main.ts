import "reflect-metadata";
import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { AppModule } from "./app.module.js";
import { loadEnvironment } from "./config/environment.js";
import { createApiFastifyAdapter } from "./http/api-fastify-adapter.js";
import { ApiHttpMetrics } from "./observability/http-metrics.js";

async function bootstrap(): Promise<void> {
  const environment = loadEnvironment();
  const metrics = environment.apiMetricsEnabled
    ? new ApiHttpMetrics()
    : undefined;
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    createApiFastifyAdapter(
      environment.logLevel,
      metrics,
      environment.apiMetricsToken,
    ),
    // Fastify/Pino is the structured request logger; keep Nest's console
    // logger disabled so stdout remains machine-readable JSON.
    { logger: false },
  );

  await app.listen(environment.port, "0.0.0.0");
}

void bootstrap();
