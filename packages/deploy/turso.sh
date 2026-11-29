#!/usr/bin/env bash
# turso — fast one-shot SQL against the business Turso DB.
# Reads credentials from packages/deploy/.env (never prints them).
# Usage:
#   bash packages/deploy/turso.sh "SELECT id, name FROM categories LIMIT 5"
#   bash packages/deploy/turso.sh "UPDATE categories SET deleted_at='…' WHERE id='…'"
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
export $(grep -E '^BUSINESS_TURSO_(DATABASE_URL|AUTH_TOKEN)=' "$root/packages/deploy/.env" | xargs)
url="${BUSINESS_TURSO_DATABASE_URL/turso:\/\//https:\/\/}"

python3 - "$url" "$BUSINESS_TURSO_AUTH_TOKEN" "$1" << 'PYEOF'
import json, sys, urllib.request

url, token, sql = sys.argv[1], sys.argv[2], sys.argv[3]
body = json.dumps({
    "requests": [{"type": "execute", "stmt": {"sql": sql}}]
}).encode()
req = urllib.request.Request(
    f"{url}/v2/pipeline",
    data=body,
    headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
)
with urllib.request.urlopen(req, timeout=30) as res:
    data = json.load(res)

result = data["results"][0]["response"]
if result["type"] != "execute":
    print(json.dumps(result, indent=1))
    sys.exit(1)
r = result["result"]
cols = [c["name"] for c in r["cols"]]
widths = [len(c) for c in cols]
rows = [[c.get("value", "NULL") for c in row] for row in r["rows"]]
for row in rows:
    for i, cell in enumerate(row):
        widths[i] = max(widths[i], len(str(cell)))
print("  ".join(c.ljust(w) for c, w in zip(cols, widths)))
for row in rows:
    print("  ".join(str(c).ljust(w) for c, w in zip(row, widths)))
print(f"\n({len(rows)} row(s), {r['query_duration_ms']} ms)")
PYEOF
