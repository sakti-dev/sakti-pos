#!/usr/bin/env bash
# turso-dump — full logical dump of the business Turso DB to stdout
# (schema + rows as SQL). Reads credentials from packages/deploy/.env,
# never prints them. Used by `api:dev` auto-clone; also handy ad hoc:
#   bash packages/deploy/turso-dump.sh > /tmp/prod.sql
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
export $(grep -E '^BUSINESS_TURSO_(DATABASE_URL|AUTH_TOKEN)=' "$root/packages/deploy/.env" | xargs)
url="${BUSINESS_TURSO_DATABASE_URL/turso:\/\//https:\/\/}"

python3 - "$url" "$BUSINESS_TURSO_AUTH_TOKEN" << 'PYEOF'
import json, sys, urllib.request

url, token = sys.argv[1], sys.argv[2]

def pipeline(stmts):
    body = json.dumps({
        "requests": [{"type": "execute", "stmt": {"sql": s}} for s in stmts]
    }).encode()
    req = urllib.request.Request(
        f"{url}/v2/pipeline",
        data=body,
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=60) as res:
        data = json.load(res)
    out = []
    for item in data["results"]:
        resp = item["response"]
        if resp["type"] != "execute":
            raise SystemExit(f"query failed: {json.dumps(resp)[:200]}")
        r = resp["result"]
        cols = [c["name"] for c in r["cols"]]
        rows = [[c.get("value") for c in row] for row in r["rows"]]
        out.append((cols, rows))
    return out

def sql_literal(value, decltype):
    if value is None:
        return "NULL"
    if decltype == "integer":
        return str(int(value))
    if decltype == "real":
        return str(float(value))
    if decltype == "blob":
        return f"X'{value}'"
    return "'" + str(value).replace("'", "''") + "'"

# 1. Tables + their CREATE statements (skip internal/libsql tables),
#    plus every named index — without them drizzle-kit push mis-diffs.
tables_q = ("SELECT name, sql FROM sqlite_master "
            "WHERE type='table' AND name NOT LIKE 'sqlite_%' "
            "AND name NOT LIKE '\\_%' ESCAPE '\\' "
            "AND name NOT LIKE '%_indexes' AND name NOT LIKE '%_keys' "
            "ORDER BY name")
indexes_q = ("SELECT name, sql FROM sqlite_master "
             "WHERE type='index' AND sql IS NOT NULL ORDER BY name")
(_, table_rows), (_, index_rows) = pipeline([tables_q, indexes_q])

for name, create_sql in table_rows:
    name = str(name)
    print(f"-- table {name}")
    print(str(create_sql) + ";")
    # 2. Rows (column names come from an empty SELECT).
    ((cols, _), (rcols, rows)) = pipeline([
        f'SELECT * FROM "{name}" LIMIT 0',
        f'SELECT * FROM "{name}"',
    ])
    collist = ", ".join(f'"{c}"' for c in cols)
    for row in rows:
        values = ", ".join(sql_literal(v, t) for v, t in zip(row, rcols))
        print(f'INSERT INTO "{name}" ({collist}) VALUES ({values});')

print("-- indexes")
for _name, create_sql in index_rows:
    print(str(create_sql) + ";")
print("-- dump complete")
PYEOF
