import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  createConfiguredEvaluationResponse,
  createDefaultEvaluationResponse,
  createRolloutEvaluationResponse,
  createTargetingEvaluationResponse,
  evaluateEvaluationTargetingRules,
  parseEvaluationRequest,
  parseEvaluationTargetingConfiguration,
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
              targeting: true,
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

    // The Boolean switch remains an unconditional off control and takes
    // precedence over all targeting rules.
    if (!configuration.enabled) {
      return createConfiguredEvaluationResponse(flagKey, false);
    }

    // Validate persisted configuration again at the evaluation boundary. A
    // corrupt or stale targeting document fails closed rather than broadening
    // a match or silently skipping the configured rules.
    const targeting = parseEvaluationTargetingConfiguration(configuration.targeting);
    if (!targeting) {
      return createDefaultEvaluationResponse(flagKey);
    }

    const targetingResult = evaluateEvaluationTargetingRules(
      request.context.attributes,
      targeting.rules,
      targeting.segments,
    );
    if (!targetingResult) {
      return createDefaultEvaluationResponse(flagKey);
    }
    if (targetingResult.matched) {
      return createTargetingEvaluationResponse(flagKey, targetingResult.value);
    }

    // No matching targeting rule falls through to the existing rollout and
    // configured-default behavior for this environment.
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
