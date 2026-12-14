#!/usr/bin/env sh
# One-command safe push (Mac / Linux / Git Bash):  sh push.sh
# Normal push only (no force). Live data lives in MySQL / DATA_DIR and is never part of git.
cd "$(dirname "$0")" || exit 1
[ -d .git ] || git init
git config core.autocrlf false
git remote remove origin 2>/dev/null
git remote add origin https://github.com/zaeemriaz23-tech/the-umrah-store-portal.git
git fetch origin && git reset origin/main && git add -A && { git commit -m "v3.31.0: hotels only (flights off), listed-hotel search, enquiries and chat need login, mobile fixes" || true; } && git push origin HEAD:main && echo "DONE - pushed. Wait for redeploy, then hard refresh."
