import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { createEvaluationRefreshEvent } from "@feature-flags/contracts/realtime";

import { EvaluationCredentialService } from "./evaluation-credential.service.js";

export const EVALUATION_STREAM_MAX_CONNECTIONS_PER_CREDENTIAL = 5;
export const EVALUATION_STREAM_MAX_CONNECTIONS_TOTAL = 1_000;
export const EVALUATION_STREAM_HEARTBEAT_INTERVAL_MS = 15_000;
export const EVALUATION_STREAM_REVALIDATION_INTERVAL_MS = 30_000;

export interface EvaluationEventStreamSink {
  write(chunk: string): boolean;
  end(): void;
  onClose(listener: () => void): void;
}

export interface EvaluationEventStreamHandle {
  start(): void;
  close(): void;
}

interface ActiveConnection {
  readonly credentialHash: string;
  readonly environmentId: string;
  readonly sink: EvaluationEventStreamSink;
  closed: boolean;
  started: boolean;
}

/** Bounded process-local SSE sessions. Raw bearer credentials are never retained. */
@Injectable()
export class EvaluationEventStreamService implements OnModuleDestroy {
  private readonly connections = new Set<ActiveConnection>();
  private readonly connectionsByCredential = new Map<string, Set<ActiveConnection>>();
  private heartbeatTimer: ReturnType<typeof setInterval> | undefined;
  private revalidationTimer: ReturnType<typeof setInterval> | undefined;
  private revalidationInFlight = false;

  constructor(private readonly credentials: EvaluationCredentialService) {}

  get activeConnectionCount(): number {
    return this.connections.size;
  }

  open(
    credentialHash: string,
    environmentId: string,
    sink: EvaluationEventStreamSink,
  ): EvaluationEventStreamHandle | null {
    if (
      !/^[a-f0-9]{64}$/.test(credentialHash) ||
      !environmentId ||
      this.connections.size >= EVALUATION_STREAM_MAX_CONNECTIONS_TOTAL
    ) {
      return null;
    }

    const perCredential = this.connectionsByCredential.get(credentialHash);
    if (
      perCredential &&
      perCredential.size >= EVALUATION_STREAM_MAX_CONNECTIONS_PER_CREDENTIAL
    ) {
      return null;
    }

    const connection: ActiveConnection = {
      credentialHash,
      environmentId,
      sink,
      closed: false,
      started: false,
    };
    this.connections.add(connection);
    const bucket = perCredential ?? new Set<ActiveConnection>();
    bucket.add(connection);
    this.connectionsByCredential.set(credentialHash, bucket);

    sink.onClose(() => this.closeConnection(connection, false));

    return {
      start: () => {
        if (connection.closed || connection.started) return;
        connection.started = true;
        this.ensureTimers();
      },
      close: () => this.closeConnection(connection, true),
    };
  }

  /** Send one refresh-only event to subscribers scoped to an environment. */
  publishRefresh(environmentId: string): number {
    const event = createEvaluationRefreshEvent();
    const chunk = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
    let delivered = 0;

    for (const connection of [...this.connections]) {
      if (
        connection.closed ||
        !connection.started ||
        connection.environmentId !== environmentId
      ) {
        continue;
      }
      let writable = false;
      try {
        writable = connection.sink.write(chunk);
      } catch {
        writable = false;
      }
      if (!writable) {
        this.closeConnection(connection, true);
        continue;
      }
      delivered += 1;
    }
    return delivered;
  }

  /** Heartbeats are SSE comments, not domain events. */
  sendHeartbeats(): void {
    for (const connection of [...this.connections]) {
      if (connection.closed || !connection.started) continue;
      if (!connection.sink.write(": keep-alive\n\n")) {
        this.closeConnection(connection, true);
      }
    }
  }

  /** Batch-check all active stream scopes with one credential-store query. */
  async revalidateConnections(): Promise<void> {
    if (this.revalidationInFlight) return;
    const activeConnections = [...this.connections].filter(
      (connection) => !connection.closed && connection.started,
    );
    if (activeConnections.length === 0) return;

    this.revalidationInFlight = true;
    try {
      const activeScopes = await this.credentials.findActiveCredentialScopes(
        activeConnections.map((connection) => ({
          tokenHash: connection.credentialHash,
          environmentId: connection.environmentId,
        })),
      );
      for (const connection of activeConnections) {
        const scope = `${connection.credentialHash}:${connection.environmentId}`;
        if (!connection.closed && !activeScopes.has(scope)) {
          this.closeConnection(connection, true);
        }
      }
    } catch {
      // Fail closed on credential-store errors; an unverifiable stream must not remain open.
      for (const connection of activeConnections) {
        this.closeConnection(connection, true);
      }
    } finally {
      this.revalidationInFlight = false;
    }
  }

  onModuleDestroy(): void {
    for (const connection of [...this.connections]) {
      this.closeConnection(connection, true);
    }
    this.stopTimersIfIdle();
  }

  private ensureTimers(): void {
    if (!this.heartbeatTimer) {
      this.heartbeatTimer = setInterval(
        () => this.sendHeartbeats(),
        EVALUATION_STREAM_HEARTBEAT_INTERVAL_MS,
      );
      this.heartbeatTimer.unref?.();
    }
    if (!this.revalidationTimer) {
      this.revalidationTimer = setInterval(
        () => void this.revalidateConnections(),
        EVALUATION_STREAM_REVALIDATION_INTERVAL_MS,
      );
      this.revalidationTimer.unref?.();
    }
  }

  private closeConnection(connection: ActiveConnection, endResponse: boolean): void {
    if (connection.closed) return;
    connection.closed = true;
    this.connections.delete(connection);

    const bucket = this.connectionsByCredential.get(connection.credentialHash);
    bucket?.delete(connection);
    if (bucket?.size === 0) {
      this.connectionsByCredential.delete(connection.credentialHash);
    }

    if (endResponse) {
      try {
        connection.sink.end();
      } catch {
        // The peer may already have closed the raw socket.
      }
    }
    this.stopTimersIfIdle();
  }

  private stopTimersIfIdle(): void {
    if (this.connections.size > 0) return;
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.revalidationTimer) clearInterval(this.revalidationTimer);
    this.heartbeatTimer = undefined;
    this.revalidationTimer = undefined;
  }
}
