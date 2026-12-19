#!/bin/sh
# Dev only: the editor's waits and host failures into .shots/<prefix>*.png (e.g. sh scripts/shots/waits.sh before-).
cd "$(dirname "$0")"
p=${1:-shot-}
PREFIX="$p" GH=remote node real.mjs quiet sandbox-pr1.orcareview unified gh waits 2>&1 | grep -v Warning | grep -i "shot\|EXC\|rror\|note"
PREFIX="$p" NOHUNKS=fail node real.mjs quiet sample.orcareview unified gh diff 2>&1 | grep -v Warning | grep -i "shot\|EXC\|rror\|head\|alerts\|screen"
PREFIX="$p" NOHUNKS=norepo node real.mjs quiet sample.orcareview unified gh norepo 2>&1 | grep -v Warning | grep -i "shot\|EXC\|rror\|head\|alerts\|screen"
PREFIX="$p" node real.mjs quiet sample.orcareview unified gh handoff 2>&1 | grep -v Warning | grep -i "shot\|EXC\|rror\|dialog\|decided\|check"
