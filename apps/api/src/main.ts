import "reflect-metadata";
import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import {
  FastifyAdapter,
  NestFastifyApplication,
} from "@nestjs/platform-fastify";
import { AppModule } from "./app.module.js";
import { loadEnvironment } from "./config/environment.js";
import { API_HTTP_BODY_LIMIT_BYTES } from "./http/api-http-options.js";

async function bootstrap(): Promise<void> {
  const environment = loadEnvironment();
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ bodyLimit: API_HTTP_BODY_LIMIT_BYTES }),
  );

  await app.listen(environment.port, "0.0.0.0");
}

void bootstrap();
