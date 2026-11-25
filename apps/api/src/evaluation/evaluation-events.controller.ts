import {
  BadRequestException,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
  NotAcceptableException,
  UseGuards,
  Req,
  Res,
} from "@nestjs/common";
import type { ServerResponse } from "node:http";

import {
  EvaluationCredentialGuard,
  type EvaluationAuthenticatedRequest,
} from "./evaluation-credential.guard.js";
import { LimitEndpoint } from "../rate-limit/endpoint-rate-limit.guard.js";
import { EVALUATION_STREAM_OPEN_RATE_LIMIT } from "../rate-limit/policies.js";
import { EvaluationEventStreamService } from "./evaluation-event-stream.service.js";

interface EvaluationEventsRequest extends EvaluationAuthenticatedRequest {
  readonly headers: EvaluationAuthenticatedRequest["headers"] & {
    readonly accept?: string | readonly string[];
  };
  readonly url: string;
  readonly query?: Readonly<Record<string, unknown>>;
  readonly body?: unknown;
}

interface EvaluationEventsReply {
  hijack(): void;
  readonly raw: ServerResponse;
}

function acceptsEventStream(value: string | readonly string[] | undefined): boolean {
  const headerValues: readonly string[] =
    typeof value === "string" ? [value] : value ?? [];
  return headerValues.some((header: string) =>
    header.split(",").some((entry: string) => {
      const mediaType = entry.split(";")[0]?.trim().toLowerCase();
      return mediaType === "text/event-stream" || mediaType === "*/*";
    }),
  );
}

@Controller("evaluation")
@UseGuards(EvaluationCredentialGuard)
export class EvaluationEventsController {
  constructor(private readonly streams: EvaluationEventStreamService) {}

  @Get("events")
  @LimitEndpoint(EVALUATION_STREAM_OPEN_RATE_LIMIT)
  open(
    @Req() request: EvaluationEventsRequest,
    @Res() reply: EvaluationEventsReply,
  ): void {
    if (
      typeof request.evaluationEnvironmentId !== "string" ||
      request.evaluationEnvironmentId.length === 0 ||
      typeof request.evaluationCredentialRateLimitKey !== "string" ||
      request.evaluationCredentialRateLimitKey.length === 0
    ) {
      throw new InternalServerErrorException(
        "Evaluation credential guard did not attach stream scope.",
      );
    }

    if (
      request.url.includes("?") ||
      (request.query !== undefined && Object.keys(request.query).length > 0) ||
      request.body !== undefined
    ) {
      throw new BadRequestException(
        "Evaluation event subscriptions do not accept query parameters or a request body.",
      );
    }
    if (!acceptsEventStream(request.headers.accept)) {
      throw new NotAcceptableException("Accept: text/event-stream is required.");
    }

    const raw = reply.raw;
    const handle = this.streams.open(
      request.evaluationCredentialRateLimitKey,
      request.evaluationEnvironmentId,
      {
        write: (chunk) => raw.write(chunk),
        end: () => {
          if (!raw.destroyed && !raw.writableEnded) raw.end();
        },
        onClose: (listener) => {
          raw.once("close", listener);
          raw.once("error", listener);
        },
      },
    );
    if (!handle) {
      throw new HttpException(
        "The evaluation event stream connection limit has been reached.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    reply.hijack();
    try {
      raw.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
        Connection: "keep-alive",
      });
      if (!raw.write(": connected\n\n")) {
        handle.close();
        return;
      }
      handle.start();
    } catch {
      handle.close();
      raw.destroy();
    }
  }
}
