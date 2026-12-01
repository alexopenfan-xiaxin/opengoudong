#!/usr/bin/env bash
# Validate an arbitrary decoded tree end-to-end (brand -> build -> sign -> verify).
# usage: bash tools/port-check.sh [tree] [versionName]
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"; cd "$ROOT"
TREE="${1:-build/dec}"; VER="${2:-2.12.18}"
export PATH=/data/dsh/home/tools/jre/bin:/data/dsh/home/miniconda3/bin:$PATH
export JAVA_HOME=/data/dsh/home/tools/jre
BT="$ROOT/build/tools/x/android-15"
mkdir -p build/tmp
[ -f "$TREE/apktool.yml" ] || { echo "not a decode tree: $TREE" >&2; exit 2; }
node tools/patch-brand.mjs "$TREE" com.goudong.open "$VER" >/tmp/port.brand.log 2>&1 || { tail -5 /tmp/port.brand.log; exit 1; }
java -Duser.home="$ROOT/build/home" -Djava.io.tmpdir="$ROOT/build/tmp" -jar build/tools/apktool.jar b "$TREE" -o build/port-unsigned.apk >/tmp/port.build.log 2>&1 || { tail -20 /tmp/port.build.log; exit 1; }
"$BT/zipalign" -P 16 -f 4 build/port-unsigned.apk build/port-aligned.apk
"$BT/apksigner" sign --ks tools/signing/goudong-signing.keystore --ks-pass pass:android --key-pass pass:android \
  --ks-key-alias gd --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
  --out build/port-patched.apk build/port-aligned.apk
python3 tools/liquidglass/verify.py --apk build/port-patched.apk --smali14 "$TREE/smali_classes14" --smali-dec "$TREE" \
  --src build/lg-src --zipalign "$BT/zipalign" --apksigner "$BT/apksigner" --expect-dex 14 2>&1 | grep -E "\[FAIL\]|problems|PASSED|FAILED" | head -60
