#!/usr/bin/env bash
# Deploy this app to Cloud Run, safely.
#
#   ./deploy.sh              check everything, ask, then deploy
#   ./deploy.sh --yes        don't ask before deploying
#   ./deploy.sh --no-tests   skip the tests
#   ./deploy.sh --any-branch allow deploying from a branch other than the deploy branch
#
# The project, region and service are named on every gcloud call, so it does not matter which project
# gcloud is currently set to (for example, after working on another app). Your gcloud setting is not changed.
# Override any setting below with an environment variable, for example:
#   PROJECT=my-project REGION=europe-west1 SERVICE=my-app ./deploy.sh
#
# Only the code is deployed. Environment variables, secrets, the service account and the instance limit
# already set on the service are kept as they are. This script never creates a service: the first deploy
# of a new app is done by hand, on purpose.

set -euo pipefail

# ---- settings for this app (filled in when the script is added to a repo) ----
PROJECT="${PROJECT:-daily-focus-agent}"
REGION="${REGION:-europe-west1}"
SERVICE="${SERVICE:-rock-manager}"
BRANCH="${BRANCH:-main}"              # the only branch deployed from, unless --any-branch
TEST_CMD="${TEST_CMD-cd game && npm test && npm run build}"        # empty means there are no tests to run
HEALTH_PATH="${HEALTH_PATH:-/}"  # checked after the deploy; empty means check "/"
# ------------------------------------------------------------------------------

ask=1
tests=1
any_branch=0
for arg in "$@"; do
  case "$arg" in
    --yes|-y) ask=0 ;;
    --no-tests) tests=0 ;;
    --any-branch) any_branch=1 ;;
    -h|--help) sed -n '2,17p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $arg (try --help)" >&2; exit 2 ;;
  esac
done

step() { printf '\n\033[1m%s\033[0m\n' "$*"; }
ok()   { printf '  \033[32m✓\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }
fail() { printf '  \033[31m✗\033[0m %s\n' "$*" >&2; exit 1; }

for name in PROJECT REGION SERVICE BRANCH; do
  case "${!name}" in __*__|"") fail "$name is not set. Edit the settings at the top of $0." ;; esac
done
case "$TEST_CMD" in __*__) TEST_CMD="" ;; esac
case "$HEALTH_PATH" in __*__|"") HEALTH_PATH="/" ;; esac

# Run from the repo root, wherever the script is called from.
cd "$(dirname "$0")"

step "Checking Google Cloud"
command -v gcloud >/dev/null 2>&1 || fail "gcloud is not installed or not on your PATH."
account="$(gcloud auth list --filter=status:ACTIVE --format='value(account)' 2>/dev/null | head -n 1)"
[ -n "$account" ] || fail "gcloud is not signed in. Run: gcloud auth login"
ok "Signed in as $account"

active="$(gcloud config get-value project 2>/dev/null || true)"
if [ "$active" != "$PROJECT" ]; then
  warn "gcloud is set to '${active:-none}'. This script uses '$PROJECT' anyway and leaves that setting alone."
fi

url="$(gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" --format='value(status.url)' 2>/dev/null || true)"
[ -n "$url" ] || fail "No Cloud Run service '$SERVICE' in project '$PROJECT', region '$REGION'. Nothing deployed.
    Check with: gcloud run services list --project $PROJECT
    (This stops a deploy from quietly creating a new service in the wrong place.)"
ok "Found $SERVICE in $PROJECT ($REGION): $url"

step "Checking the code"
if git rev-parse --git-dir >/dev/null 2>&1; then
  branch="$(git rev-parse --abbrev-ref HEAD)"
  if [ "$branch" != "$BRANCH" ] && [ "$any_branch" -eq 0 ]; then
    fail "You are on '$branch', not $BRANCH. Switch with: git checkout $BRANCH (or use --any-branch)."
  fi
  if [ -n "$(git status --porcelain)" ]; then
    git status --short
    fail "There are uncommitted changes. Commit or stash them first, so what is deployed is what is in git."
  fi
  if git fetch --quiet origin "$branch" 2>/dev/null; then
    behind="$(git rev-list --count "HEAD..origin/$branch" 2>/dev/null || echo 0)"
    ahead="$(git rev-list --count "origin/$branch..HEAD" 2>/dev/null || echo 0)"
    [ "$behind" -eq 0 ] || fail "Your $branch is $behind commit(s) behind GitHub. Run: git pull"
    [ "$ahead" -eq 0 ] || warn "Your $branch has $ahead commit(s) not pushed to GitHub yet."
  else
    warn "Could not reach GitHub to check for newer commits."
  fi
  commit="$(git log -1 --format='%h %s')"
  ok "Deploying $branch at $commit"
else
  warn "Not a git checkout, so the branch and changes were not checked."
  commit="(no git)"
fi

if [ "$tests" -eq 1 ]; then
  if [ -n "$TEST_CMD" ]; then
    step "Running the tests"
    bash -c "$TEST_CMD" || fail "Tests failed. Nothing deployed."
    ok "Tests passed"
  else
    warn "No test command is set, so no tests were run."
  fi
fi

step "Ready"
echo "  Project:  $PROJECT"
echo "  Region:   $REGION"
echo "  Service:  $SERVICE"
echo "  Code:     $commit"
if [ "$ask" -eq 1 ]; then
  read -r -p "Deploy now? [y/N] " answer
  case "$answer" in y|Y|yes|Yes) ;; *) echo "Nothing deployed."; exit 0 ;; esac
fi

step "Deploying (this takes a few minutes)"
gcloud run deploy "$SERVICE" --source . --project "$PROJECT" --region "$REGION" --quiet

step "Checking it is up"
if command -v curl >/dev/null 2>&1 && curl -fsS --max-time 20 "$url$HEALTH_PATH" >/dev/null 2>&1; then
  ok "$url$HEALTH_PATH answers"
else
  warn "Could not confirm $url$HEALTH_PATH. Open the app to check."
fi
echo
echo "Done. $url is running the new version."
