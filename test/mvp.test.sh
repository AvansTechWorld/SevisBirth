#!/usr/bin/env bash
set -u
cd "$(dirname "$0")/.."
PORT=3799; J=/tmp/mvp.cookies; rm -f "$J"; rm -f data/registrations.json logs/*.log logs/*.out
PASS=0; FAIL=0
ok(){ echo "  PASS: $1"; PASS=$((PASS+1)); }
bad(){ echo "  FAIL: $1"; FAIL=$((FAIL+1)); }
eq(){ [ "$1" = "$2" ] && ok "$3 ($1)" || bad "$3 (got '$1' want '$2')"; }
has(){ echo "$1" | grep -q "$2" && ok "$3" || bad "$3 :: $(echo "$1"|head -c140)"; }

AUTO_ENTER_CHW=true PORT=$PORT node server.js > logs/mvp.out 2>&1 & SRV=$!
trap 'kill $SRV 2>/dev/null' EXIT
sleep 1.3
B="http://localhost:$PORT"

echo "1) shell + auto demo session"
CODE=$(curl -s -c $J -o /dev/null -w '%{http_code}' $B/)
eq "$CODE" "200" "GET / (auto-enter)"
has "$(curl -s -b $J $B/auth/me)" '"authenticated":true' "auto demo CHW session"
CSRF=$(grep -i csrf $J | tail -1 | awk '{print $7}')
has "$(curl -s -b $J $B/api/runtime)" '"demoMode":true' "runtime demo"

echo "2) assets"
for a in /assets/app.js /assets/styles.css /icon.svg; do
  eq "$(curl -s -b $J -o /dev/null -w '%{http_code}' $B$a)" "200" "asset $a"
done

echo "3) SevisPass parent verify (SSO demo flow)"
VS=$(curl -s -b $J -H "x-csrf-token: $CSRF" -H 'content-type: application/json' -d '{"purpose":"parent"}' $B/api/verify/start)
has "$VS" '"qrSvg"' "verify start returns SVG QR"
has "$VS" '<svg' "QR is an SVG string"
VID=$(echo "$VS" | sed -n 's/.*"sessionId":"\([^"]*\)".*/\1/p')
curl -s -X POST "$B/mock-sso/approve?session=$VID&name=Mary%20Songo" >/dev/null
VR=$(curl -s -b $J $B/api/verify/$VID)
has "$VR" '"status":"verified"' "parent verified"
has "$VR" 'Mary Songo' "parent name disclosed"
SUB=$(echo "$VR" | sed -n 's/.*"sub":"\([^"]*\)".*/\1/p')

echo "4) submit registration (real PNGCIR fields + consent)"
REG='{"registration":{"birthType":"live","multiplicity":"single","consent":{"agreed":true,"at":"2026-01-01T00:00:00Z","version":"v1"},"verification":{"method":"sevispass","sub":"'$SUB'","name":"Mary Songo"},"child":{"firstName":"Anna","middleName":"","lastName":"Songo","sex":"Female","dob":"2026-02-01","clinicBookSighted":true},"birth":{"place":"Kunjingini Health Post","villageOrTown":"Kunjingini","province":"East Sepik","district":"Wosera-Gawi","attendant":"Community Health Worker","gps":{"lat":-4.2,"lng":143.2}},"mother":{"name":"Mary Songo","maidenName":"Kaupa"},"father":{"name":"John Songo"},"witnesses":[{"name":"Pastor Luke","role":"Pastor or Religious Leader"}]}}'
R=$(curl -s -b $J -H "x-csrf-token: $CSRF" -H 'idempotency-key: mvp-1' -H 'content-type: application/json' -d "$REG" $B/api/registrations)
has "$R" '"status":"submitted"' "submitted (awaiting registrar)"
ID=$(echo "$R" | grep -o 'SB-2026-[0-9]*' | head -1)
has "$R" 'SB-2026-' "got reference id"

echo "5) validation rejects missing consent"
BAD='{"registration":{"birthType":"live","multiplicity":"single","consent":{"agreed":false},"child":{"firstName":"","lastName":"X","sex":"Male","dob":"2026-01-01"},"birth":{"place":"","villageOrTown":"","province":"NCD","district":"","attendant":"Doctor"},"mother":{"name":""},"witnesses":[]}}'
eq "$(curl -s -b $J -H "x-csrf-token: $CSRF" -o /dev/null -w '%{http_code}' -H 'content-type: application/json' -d "$BAD" $B/api/registrations)" "422" "missing consent -> 422"

echo "6) registrar queue shows it, then approve"
Q=$(curl -s -b $J $B/registrar/api/queue)
has "$Q" "$ID" "record in registrar queue"
curl -s -b $J -H "x-csrf-token: $CSRF" -H 'content-type: application/json' -d '{}' $B/registrar/api/$ID/approve >/dev/null
echo "7) worker now sees Registered"
has "$(curl -s -b $J $B/api/registrations/$ID)" '"status":"registered"' "status flipped to registered"
has "$(curl -s -b $J $B/registrar/api/queue)" '"count":0' "queue empty after approval"

echo "8) idempotent resubmit"
has "$(curl -s -b $J -H "x-csrf-token: $CSRF" -H 'idempotency-key: mvp-1' -H 'content-type: application/json' -d "$REG" $B/api/registrations)" '"idempotent":true' "idempotent replay"

echo ""; echo "=== RESULT: $PASS passed, $FAIL failed ==="
grep -i error logs/mvp.out || echo "(no server errors)"
kill $SRV 2>/dev/null; exit $FAIL
