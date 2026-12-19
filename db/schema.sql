CREATE TABLE IF NOT EXISTS identity_guard (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  association text NOT NULL
);
CREATE TABLE IF NOT EXISTS scans (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  observed_at timestamptz NOT NULL,
  source text NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('ok','partial','error')),
  total integer,
  observed integer NOT NULL,
  pages integer NOT NULL,
  reason text
);
CREATE TABLE IF NOT EXISTS tickets (
  operation text NOT NULL,
  ref text NOT NULL,
  opened_at timestamptz NOT NULL,
  changed_at timestamptz NOT NULL,
  last_seen bigint NOT NULL REFERENCES scans(id),
  data jsonb NOT NULL,
  PRIMARY KEY (operation, ref)
);
CREATE INDEX IF NOT EXISTS recent_tickets ON tickets(opened_at);
CREATE INDEX IF NOT EXISTS recent_scans ON scans(observed_at DESC);
CREATE TABLE IF NOT EXISTS revisions (
  operation text NOT NULL,
  ref text NOT NULL,
  scan bigint NOT NULL REFERENCES scans(id),
  state text NOT NULL,
  reason text,
  sector text NOT NULL,
  PRIMARY KEY (operation,ref,scan)
);
CREATE TABLE IF NOT EXISTS queue_readings (
  scan bigint PRIMARY KEY REFERENCES scans(id),
  details jsonb NOT NULL
);

-- Acompanhamento interno. O identificador inclui a abertura da ocorrência.
CREATE TABLE IF NOT EXISTS supervision_events (
  request_id text PRIMARY KEY,
  association text NOT NULL,
  operation text NOT NULL,
  channel text NOT NULL,
  ref text NOT NULL,
  occurrence text NOT NULL,
  actor text NOT NULL,
  result text NOT NULL CHECK (result IN ('claimed','changed','taken')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS supervision_one_owner
  ON supervision_events(association,occurrence) WHERE result='claimed';
