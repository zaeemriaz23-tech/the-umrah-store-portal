#!/usr/bin/env sh
# One command (Mac / Linux / Git Bash):  sh push.sh "what changed"
cd "$(dirname "$0")" || exit 1
node scripts/deploy.js "$@"
