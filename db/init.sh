#!/bin/sh
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set=appkey="$APP_KEY" <<'SQL'
CREATE ROLE supervisora LOGIN PASSWORD :'appkey';
GRANT CONNECT ON DATABASE supervisora TO supervisora;
GRANT USAGE, CREATE ON SCHEMA public TO supervisora;
SQL
