#!/bin/sh
# Dev only: the parts of the review screen in their named states: one picture per part and theme in .shots/parts/, and with no name a sheet of them all.
# sh scripts/shots/parts.sh [name] [--dark|--light]   (both themes without one; LOC=ko for another language, DSF=2 for sharper pictures)
set -e
cd "$(dirname "$0")/../.."
name= themes='dark light'
for arg; do
  case $arg in
    --dark | --light) themes=${arg#--} ;;
    -*) echo "Usage: sh scripts/shots/parts.sh [name] [--dark|--light]" >&2; exit 2 ;;
    *) name=$arg ;;
  esac
done
export SHOTS_DIR=.shots/parts GH=remote LOCAL=merge W="${W:-900}" LOC="${LOC:-en}"
ENTRY=scripts/shots/parts.ts sh scripts/shots/build.sh
for theme in $themes; do THEME=$theme node scripts/shots/real.mjs off thread-scroll unified parts "$name"; done
