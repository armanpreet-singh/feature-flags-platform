import {
  Body,
  Controller,
  HttpCode,
  InternalServerErrorException,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";

import {
  EvaluationCredentialGuard,
  type EvaluationAuthenticatedRequest,
} from "../evaluation/evaluation-credential.guard.js";
import { LimitEndpoint } from "../rate-limit/endpoint-rate-limit.guard.js";
import { ANALYTICS_INGESTION_RATE_LIMIT } from "../rate-limit/policies.js";
import { AnalyticsIngestionService } from "./analytics-ingestion.service.js";

@Controller("analytics")
@UseGuards(EvaluationCredentialGuard)
export class AnalyticsEventsController {
  constructor(private readonly analytics: AnalyticsIngestionService) {}

  @Post("events")
  @HttpCode(202)
  @LimitEndpoint(ANALYTICS_INGESTION_RATE_LIMIT)
  ingest(
    @Req() request: EvaluationAuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const environmentId = request.evaluationEnvironmentId;
    if (typeof environmentId !== "string" || environmentId.length === 0) {
      throw new InternalServerErrorException(
        "Evaluation credential guard did not attach environment scope.",
      );
    }
    return this.analytics.ingest(environmentId, body);
  }
}
