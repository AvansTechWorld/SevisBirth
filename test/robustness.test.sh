#!/usr/bin/env bash
set -u
cd "$(dirname "$0")/.."
PORT=3801; J=/tmp/rob.cookies; rm -f "$J"; rm -f data/registrations.json logs/*.log logs/*.out
PASS=0; FAIL=0
ok(){ echo "  PASS: $1"; PASS=$((PASS+1)); }
bad(){ echo "  FAIL: $1"; FAIL=$((FAIL+1)); }
eq(){ [ "$1" = "$2" ] && ok "$3 ($1)" || bad "$3 (got '$1' want '$2')"; }
has(){ echo "$1" | grep -q "$2" && ok "$3" || bad "$3 :: $(echo "$1"|head -c160)"; }
no(){ echo "$1" | grep -q "$2" && bad "$3 (found '$2')" || ok "$3"; }

AUTO_ENTER_CHW=true PORT=$PORT node server.js > logs/rob.out 2>&1 & SRV=$!
trap 'kill $SRV 2>/dev/null' EXIT
sleep 1.3
B="http://localhost:$PORT"
curl -s -c $J -o /dev/null $B/
CSRF=$(grep -i csrf $J | tail -1 | awk '{print $7}')

mkreg(){ # $1 = idempotency key, $2 = child first name, $3 = dob, $4 = sub
  cat <<JSON
{"registration":{"birthType":"live","multiplicity":"single","consent":{"agreed":true,"at":"2026-01-01T00:00:00Z","version":"v1"},"verification":{"method":"sevispass","sub":"$4","name":"Test Parent"},"child":{"firstName":"$2","lastName":"Kaupa","sex":"Female","dob":"$3","clinicBookSighted":true},"birth":{"place":"Kunjingini Health Post","villageOrTown":"Kunjingini","province":"East Sepik","district":"Wosera-Gawi","attendant":"Community Health Worker"},"mother":{"name":"Test Parent","maidenName":"Kaupa"},"father":{"name":""},"witnesses":[{"name":"Pastor Luke","role":"Pastor or Religious Leader"}]}}
JSON
}
post(){ curl -s -b $J -H "x-csrf-token: $CSRF" -H "idempotency-key: $1" -H 'content-type: application/json' -d "$2" $B/api/registrations; }

echo "== 1. Neutral identity: records stamp role, not a person =="
R=$(post rob-1 "$(mkreg rob-1 Anna 2026-02-01 did:sevispass:aaa)")
ID=$(echo "$R" | grep -o 'SB-2026-[0-9]*' | head -1)
has "$(curl -s -b $J $B/api/registrations/$ID)" 'Health Care Worker' "registeredBy = Health Care Worker"
no "$(curl -s -b $J $B/api/registrations/$ID)" "Sister Mary" "no persona name in record"

echo "== 2. Auto-sync safety: idempotent re-submit never duplicates =="
# The frontend's flush() re-posts queued records with the same key when back online.
before=$(curl -s -b $J $B/api/registrations | grep -o 'SB-2026-[0-9]*' | sort -u | wc -l)
post rob-1 "$(mkreg rob-1 Anna 2026-02-01 did:sevispass:aaa)" >/dev/null
post rob-1 "$(mkreg rob-1 Anna 2026-02-01 did:sevispass:aaa)" >/dev/null
after=$(curl -s -b $J $B/api/registrations | grep -o 'SB-2026-[0-9]*' | sort -u | wc -l)
eq "$before" "$after" "3x re-submit of same key -> still one record"
has "$(post rob-1 "$(mkreg rob-1 Anna 2026-02-01 did:sevispass:aaa)")" '"idempotent":true' "re-submit flagged idempotent"

echo "== 3. Concurrent submits (race) with same key -> one record =="
PIDS=""
for i in 1 2 3 4 5; do post race-1 "$(mkreg race-1 Race 2026-03-01 did:sevispass:race)" >/dev/null & PIDS="$PIDS $!"; done
wait $PIDS
cnt=$(curl -s -b $J $B/api/registrations | grep -o '"firstName":"Race"' | wc -l)
eq "$cnt" "1" "5 concurrent same-key submits -> exactly one record"

echo "== 4. Duplicate detection flags (same parent+dob+place), does NOT drop =="
post dup-a "$(mkreg dup-a Twin1 2026-04-01 did:sevispass:dup)" >/dev/null
DUPB=$(post dup-b "$(mkreg dup-b Twin1 2026-04-01 did:sevispass:dup)")
has "$DUPB" '"dedupFlag":true' "second identical -> flagged as possible duplicate"
has "$(curl -s -b $J $B/registrar/api/queue)" '"dedupFlag":true' "duplicate visible to registrar for review"

echo "== 5. Data integrity: tamper-evident seal present on stored record =="
has "$(curl -s -b $J $B/api/registrations/$ID)" '"seal"' "record carries HMAC seal"

echo "== 6. Validation robustness (bad data rejected, server never trusts kit) =="
bad_future='{"registration":{"birthType":"live","multiplicity":"single","consent":{"agreed":true},"verification":{"method":"sevispass","sub":"x"},"child":{"firstName":"F","lastName":"L","sex":"Male","dob":"2099-01-01"},"birth":{"place":"P","villageOrTown":"V","province":"NCD","district":"D","attendant":"Doctor"},"mother":{"name":"M"},"witnesses":[{"name":"W","role":"Health Worker"}]}}'
eq "$(curl -s -b $J -H "x-csrf-token: $CSRF" -o /dev/null -w '%{http_code}' -H 'content-type: application/json' -d "$bad_future" $B/api/registrations)" "422" "future DOB rejected"
bad_prov='{"registration":{"birthType":"live","multiplicity":"single","consent":{"agreed":true},"verification":{"method":"sevispass","sub":"x"},"child":{"firstName":"F","lastName":"L","sex":"Male","dob":"2026-01-01"},"birth":{"place":"P","villageOrTown":"V","province":"Atlantis","district":"D","attendant":"Doctor"},"mother":{"name":"M"},"witnesses":[{"name":"W","role":"Health Worker"}]}}'
eq "$(curl -s -b $J -H "x-csrf-token: $CSRF" -o /dev/null -w '%{http_code}' -H 'content-type: application/json' -d "$bad_prov" $B/api/registrations)" "422" "invalid province rejected"

echo "== 7. Security: CSRF + malformed body =="
eq "$(curl -s -o /dev/null -w '%{http_code}' -b $J -H 'content-type: application/json' -d "$(mkreg z Z 2026-01-01 zz)" $B/api/registrations)" "403" "submit without CSRF token -> 403"
eq "$(curl -s -o /dev/null -w '%{http_code}' -b $J -H "x-csrf-token: $CSRF" -H 'content-type: application/json' -d '{bad json' $B/api/registrations)" "400" "malformed JSON -> 400 (no crash)"
has "$(curl -s $B/healthz)" '"status":"ok"' "server still healthy after bad input"

echo "== 8. Worker sees OUTCOME only (approval process not leaked to worker) =="
no "$(curl -s -b $J $B/api/registrations/$ID)" "registryStatus.*pending.*reviewer" "no reviewer/approval internals in worker view"
curl -s -b $J -H "x-csrf-token: $CSRF" -H 'content-type: application/json' -d '{}' $B/registrar/api/$ID/approve >/dev/null
has "$(curl -s -b $J $B/api/registrations/$ID)" '"status":"registered"' "approval flips worker-visible status to registered"

echo ""; echo "=== ROBUSTNESS: $PASS passed, $FAIL failed ==="
grep -iE "error|unhandled|crash" logs/rob.out | grep -v '"error"' || echo "(no server errors in log)"
kill $SRV 2>/dev/null; exit $FAIL
