import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  createConfiguredEvaluationResponse,
  createDefaultEvaluationResponse,
  createRolloutEvaluationResponse,
  parseEvaluationRequest,
  type EvaluationResponse,
} from "@feature-flags/contracts/evaluation";

import { PrismaService } from "../prisma/prisma.service.js";
import { getRolloutBucket } from "./rollout-bucketing.js";

@Injectable()
export class EvaluationService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Evaluate one flag within a trusted environment scope.
   *
   * environmentId is resolved by the server from an environment-scoped
   * evaluation credential; it is never accepted from request JSON, query
   * parameters or caller-selected headers. User context is validated before
   * persistence access and is used only as the stable rollout identity.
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
          id: true,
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
              rolloutPercentage: true,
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

    // The Boolean switch remains an unconditional off control.
    if (!configuration.enabled) {
      return createConfiguredEvaluationResponse(flagKey, false);
    }

    // 100% preserves the existing configured-true result and avoids hashing.
    if (configuration.rolloutPercentage === 100) {
      return createConfiguredEvaluationResponse(flagKey, true);
    }

    const bucket = getRolloutBucket(flag.id, request.context.userId);
    return createRolloutEvaluationResponse(
      flagKey,
      bucket < configuration.rolloutPercentage * 100,
    );
  }
}
