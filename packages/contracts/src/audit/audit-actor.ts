/**
 * Stable identity recorded on a management audit event.
 *
 * User actors use the verified Better Auth JWT subject. Service actors use a
 * stable application-owned service identifier. Neither variant carries
 * mutable profile data or credential material.
 */
export type AuditActor =
  | {
      readonly type: "user";
      readonly id: string;
    }
  | {
      readonly type: "service";
      readonly id: string;
    };

export type AuditActorType = AuditActor["type"];
