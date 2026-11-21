import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  createConfiguredEvaluationResponse,
  createDefaultEvaluationResponse,
  parseEvaluationRequest,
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
   * The request context is validated here for EVAL-003; rollout and targeting
   * logic may consume it in later chunks but do not alter this Boolean lookup.
   */
  async evaluate(
    environmentId: string,
    input: unknown,
  ): Promise<EvaluationResponse> {
    const request = parseEvaluationRequest(input);
    if (!request) {
      throw new BadRequestException("Evaluation request is invalid.");
    }

    const { flagKey } = request;
    const flag = await this.prisma.featureFlag
      .findFirst({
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
      })
      .catch(() => {
        throw new ServiceUnavailableException(
          "Evaluation is temporarily unavailable.",
        );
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
