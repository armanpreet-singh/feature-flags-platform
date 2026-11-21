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
} from "./evaluation-credential.guard.js";
import { EvaluationService } from "./evaluation.service.js";

@Controller("evaluation")
@UseGuards(EvaluationCredentialGuard)
export class EvaluationController {
  constructor(private readonly evaluation: EvaluationService) {}

  @Post()
  @HttpCode(200)
  evaluate(
    @Req() request: EvaluationAuthenticatedRequest,
    @Body() body: unknown,
  ) {
    if (
      typeof request.evaluationEnvironmentId !== "string" ||
      request.evaluationEnvironmentId.length === 0
    ) {
      throw new InternalServerErrorException(
        "Evaluation credential guard did not attach environment scope.",
      );
    }
    return this.evaluation.evaluate(request.evaluationEnvironmentId, body);
  }
}
