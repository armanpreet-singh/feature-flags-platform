-- Durable, tenant-scoped invitation resend claims and provider outbox.
-- Claims are committed before provider I/O. The invitation row is never held
-- across the network request; accepted outcomes are reconciled separately.
CREATE TABLE IF NOT EXISTS auth.organization_invitation_resend_outbox (
  id text PRIMARY KEY,
  organization_id text NOT NULL
    REFERENCES auth.organization ("id") ON DELETE CASCADE,
  invitation_id text NOT NULL
    REFERENCES auth.invitation ("id") ON DELETE CASCADE,
  generation_at timestamptz NOT NULL,
  generation_digest char(64) NOT NULL UNIQUE,
  requester_hash char(64) NOT NULL,
  next_expires_at timestamptz NOT NULL,
  status text NOT NULL
    CHECK (status IN (
      'sending',
      'provider_accepted',
      'completed',
      'retryable',
      'failed',
      'cancelled',
      'accepted_not_pending'
    )),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  lease_token uuid,
  lease_expires_at timestamptz,
  next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  provider_accepted_at timestamptz,
  completed_at timestamptz,
  last_failure_code text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT organization_invitation_resend_generation_unique
    UNIQUE (organization_id, invitation_id, generation_at)
);

ALTER TABLE auth.organization_invitation_resend_outbox
  ADD COLUMN IF NOT EXISTS next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp();

ALTER TABLE auth.organization_invitation_resend_outbox
  DROP CONSTRAINT IF EXISTS organization_invitation_resend_outbox_status_check;
ALTER TABLE auth.organization_invitation_resend_outbox
  ADD CONSTRAINT organization_invitation_resend_outbox_status_check
  CHECK (status IN (
    'sending',
    'provider_accepted',
    'completed',
    'retryable',
    'failed',
    'cancelled',
    'accepted_not_pending'
  ));

CREATE INDEX IF NOT EXISTS organization_invitation_resend_outbox_lease_idx
  ON auth.organization_invitation_resend_outbox (status, lease_expires_at);

CREATE INDEX IF NOT EXISTS organization_invitation_resend_outbox_invitation_idx
  ON auth.organization_invitation_resend_outbox
    (organization_id, invitation_id, generation_at DESC);

-- One global quota counter per pseudonymous subject, quota kind and database
-- UTC-hour bucket. The UPSERT in the application increments atomically.
CREATE TABLE IF NOT EXISTS auth.organization_invitation_resend_quota_window (
  subject_hash char(64) NOT NULL,
  quota_kind text NOT NULL CHECK (quota_kind IN ('request', 'provider')),
  hour_start timestamptz NOT NULL,
  attempt_count integer NOT NULL CHECK (attempt_count BETWEEN 1 AND 10000),
  denied_count integer NOT NULL DEFAULT 0 CHECK (denied_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (subject_hash, quota_kind, hour_start)
);

ALTER TABLE auth.organization_invitation_resend_quota_window
  ADD COLUMN IF NOT EXISTS denied_count integer NOT NULL DEFAULT 0
  CHECK (denied_count >= 0);

CREATE INDEX IF NOT EXISTS organization_invitation_resend_quota_window_retention_idx
  ON auth.organization_invitation_resend_quota_window (hour_start);

-- Cancelling or accepting an invitation invalidates active delivery claims.
-- A provider-accepted claim is retained as an explicit terminal audit state.
CREATE OR REPLACE FUNCTION auth.mark_organization_invitation_resend_claims_inactive()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."status" <> 'pending' THEN
    UPDATE auth.organization_invitation_resend_outbox
    SET
      status = CASE
        WHEN status = 'provider_accepted' THEN 'accepted_not_pending'
        ELSE 'cancelled'
      END,
      lease_expires_at = NULL,
      updated_at = clock_timestamp()
    WHERE invitation_id = NEW."id"
      AND status IN ('sending', 'provider_accepted', 'retryable');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS organization_invitation_resend_claims_inactive
  ON auth.invitation;

CREATE TRIGGER organization_invitation_resend_claims_inactive
AFTER UPDATE OF "status" ON auth.invitation
FOR EACH ROW
WHEN (OLD."status" IS DISTINCT FROM NEW."status")
EXECUTE FUNCTION auth.mark_organization_invitation_resend_claims_inactive();
