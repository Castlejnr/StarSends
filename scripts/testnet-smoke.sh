#!/usr/bin/env bash
# End-to-end run of the StarSends guarantee contract on Stellar TESTNET with
# throwaway keys. Proves the contract works on a real network and leaves
# contract IDs and transaction hashes anyone can look up.
#
# It uses a demo dollar token issued by a throwaway key (not Circle's USDC),
# because the throwaway accounts can't get testnet USDC from a faucet in CI.
# Prices come from Reflector's testnet FX oracle when it has the currency,
# otherwise from the labelled mock oracle in contracts/mock-oracle.
set -euo pipefail

NET="--network testnet"
CUR="${PAYOUT_CURRENCY:-NGN}"
REFLECTOR_FX="${REFLECTOR_FX:-CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W}"
WASM=target/wasm32v1-none/release/starsends_guarantee.wasm
ORACLE_WASM=target/wasm32v1-none/release/starsends_mock_oracle.wasm
OUT=${OUT:-testnet-run.md}
log() { echo "$@" | tee -a "$OUT" >&2; }
# Runs a stellar command, keeps its stdout, and records the tx hash it reports.
run() {
  local label="$1"; shift
  local errf; errf=$(mktemp)
  local res
  res=$("$@" 2>"$errf") || { cat "$errf" >&2; return 1; }
  local hash
  hash=$(grep -oE '[0-9a-f]{64}' "$errf" | head -1 || true)
  if [ -n "$hash" ]; then log "- $label: \`$hash\` (https://stellar.expert/explorer/testnet/tx/$hash)"; else log "- $label"; fi
  rm -f "$errf"
  echo "$res"
}

mkdir -p ~/.config/stellar && printf "[settings]\ndotenv_parent_resolution = false\n" > ~/.config/stellar/config.toml
: > "$OUT"
log "## StarSends testnet run ($(date -u +%Y-%m-%dT%H:%MZ))"
for k in admin issuer sender partner treasury; do
  stellar keys generate "ss_$k" $NET --fund --overwrite >/dev/null 2>&1
done
A() { stellar keys address "ss_$1"; }
log "- Accounts: admin $(A admin), sender $(A sender), partner $(A partner)"

ASSET="DUSD:$(A issuer)"
TOKEN=$(stellar contract asset deploy --asset "$ASSET" --source ss_issuer $NET 2>/dev/null || stellar contract id asset --asset "$ASSET" $NET)
log "- Demo dollar token (SAC): \`$TOKEN\`"
for k in sender partner treasury; do
  stellar tx new change-trust --source "ss_$k" --line "$ASSET" $NET >/dev/null 2>&1
done
stellar tx new payment --source ss_issuer --destination "$(A sender)" --asset "$ASSET" --amount 1000000000 $NET >/dev/null 2>&1

# Price feed: Reflector if it knows the currency, otherwise the labelled mock.
ORACLE="$REFLECTOR_FX"
if ! stellar contract invoke --id "$REFLECTOR_FX" --source ss_admin $NET --send=no -- lastprice --asset "{\"Other\":\"$CUR\"}" 2>/dev/null | grep -q price; then
  ORACLE=$(stellar contract deploy --wasm "$ORACLE_WASM" --source ss_admin $NET -- --admin "$(A admin)" 2>/dev/null)
  run "Mock oracle price set (Reflector had no $CUR)" stellar contract invoke --id "$ORACLE" --source ss_admin $NET -- set_price --code "$CUR" --price 66000000000 >/dev/null
  log "- Price feed: MOCK oracle \`$ORACLE\`"
else
  log "- Price feed: Reflector FX \`$ORACLE\`"
fi

CID=$(stellar contract deploy --wasm "$WASM" --source ss_admin $NET -- \
  --admin "$(A admin)" --token "$TOKEN" --oracle "$ORACLE" --treasury "$(A treasury)" \
  --fee_bps 100 --max_dev_bps 200 --max_age_secs 86400 2>/dev/null)
log "- **Guarantee contract: \`$CID\`** (https://stellar.expert/explorer/testnet/contract/$CID)"

inv() { local who="$1"; shift; stellar contract invoke --id "$CID" --source "ss_$who" $NET -- "$@"; }
# Read-only call: simulated, never submitted.
view() { stellar contract invoke --id "$CID" --source ss_admin $NET --send=no -- "$@"; }
run "add_partner" inv admin add_partner --partner "$(A partner)" --currency "$CUR" >/dev/null
RATE=$(view oracle_rate --currency "$CUR" 2>/dev/null | tr -d '"')
log "- Oracle rate ($CUR per 1 USD, x1e7): $RATE"
RHASH=$(printf 'demo-receiver' | sha256sum | cut -d' ' -f1)

ID=$(run "create (lock 50 USD)" inv sender create --funder "$(A sender)" --refund_to "$(A sender)" --partner "$(A partner)" \
  --amount 500000000 --currency "$CUR" --rate "$RATE" --receiver_hash "$RHASH" --ttl_secs 3600 | tail -1 | tr -d '"')
run "accept #$ID" inv partner accept --id "$ID" >/dev/null
PROOF=$(printf 'payout-ref-%s' "$ID" | sha256sum | cut -d' ' -f1)
run "confirm #$ID (partner paid, fee to treasury)" inv partner confirm --id "$ID" --proof "$PROOF" >/dev/null
log "- Transfer #$ID status: $(view get --id "$ID" 2>/dev/null | grep -oE '"status":"[A-Za-z]+"')"

ID2=$(run "create (lock 10 USD)" inv sender create --funder "$(A sender)" --refund_to "$(A sender)" --partner "$(A partner)" \
  --amount 100000000 --currency "$CUR" --rate "$RATE" --receiver_hash "$RHASH" --ttl_secs 3600 | tail -1 | tr -d '"')
run "cancel #$ID2 (sender takes it back)" inv sender cancel --id "$ID2" >/dev/null
log "- Transfer #$ID2 status: $(view get --id "$ID2" 2>/dev/null | grep -oE '"status":"[A-Za-z]+"')"
echo "CONTRACT_ID=$CID" > testnet-run.env
