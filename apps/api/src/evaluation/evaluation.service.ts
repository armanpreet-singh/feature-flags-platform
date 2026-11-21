import { BadRequestException, Injectable } from "@nestjs/common";
import {
  createConfiguredEvaluationResponse,
  createDefaultEvaluationResponse,
  isEvaluationFlagKey,
  type EvaluationResponse,
} from "@feature-flags/contracts/evaluation";

import { PrismaService } from "../prisma/prisma.service.js";

@Injectable()
export class EvaluationService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Evaluate one Boolean flag within a trusted environment scope.
   *
   * environmentId must be resolved by the server from an environment-scoped
   * evaluation credential (EVAL-004); it must never be taken from request
   * JSON, query parameters, or headers supplied as an environment selector.
   * Only active flags, projects, and environments participate in evaluation.
   */
  async evaluate(
    environmentId: string,
    flagKey: string,
  ): Promise<EvaluationResponse> {
    if (!isEvaluationFlagKey(flagKey)) {
      throw new BadRequestException("Evaluation flag key is invalid.");
    }

    const flag = await this.prisma.featureFlag.findFirst({
      where: {
        key: flagKey,
        archivedAt: null,
        project: {
          is: {
            archivedAt: null,
            environments: {
              some: {
                id: environmentId,
                archivedAt: null,
              },
            },
          },
        },
      },
      select: {
        environmentConfigs: {
          where: {
            environmentId,
            environment: {
              is: {
                archivedAt: null,
              },
            },
          },
          select: {
            enabled: true,
          },
          take: 1,
        },
      },
    });

    const configuration = flag?.environmentConfigs[0];
    if (!configuration) {
      return createDefaultEvaluationResponse(flagKey);
    }

    return createConfiguredEvaluationResponse(
      flagKey,
      configuration.enabled,
    );
  }
}
