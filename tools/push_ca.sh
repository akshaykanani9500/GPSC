#!/usr/bin/env bash
# Commits only ca/ and pushes it. Used by .github/workflows/daily-news.yml on a fresh checkout.
# When the branch moved on meanwhile: takes the new state, puts this run's day files on top, rebuilds the lists, tries again.
set -euo pipefail
branch="${1:-main}"
cd "$(dirname "$0")/.."

git add -A -- ca/
if git diff --cached --quiet -- ca/; then echo "nothing new in ca/"; exit 0; fi

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
keep="$(mktemp -d)"
# the day files this run made or changed (the lists are rebuilt, not carried over)
git diff --cached --name-only --diff-filter=AM -- ca/ | { grep -E '^ca/([0-9]{4}-[0-9]{2}-[0-9]{2}|status)\.json$' || true; } | while read -r f; do cp "$f" "$keep/"; done
day="$(ls "$keep" | { grep -v status || true; } | tail -1)"; day="${day%.json}"
git commit -q -m "Current affairs ${day:-lists}" -- ca/

for try in 1 2 3 4 5; do
  if git push -q origin "HEAD:$branch"; then echo "saved: ${day:-lists}"; exit 0; fi
  echo "push $try refused, taking the new state of $branch"
  sleep $((try * ${RETRY_WAIT:-5}))
  git fetch -q origin "$branch"
  before="$(git merge-base HEAD "origin/$branch")"
  git reset -q --hard "origin/$branch"
  for f in "$keep"/*.json; do
    [ -e "$f" ] || continue
    n="ca/$(basename "$f")"
    # someone else changed or added the same day: theirs stays
    if [ "$(git rev-parse -q --verify "$before:$n" || true)" = "$(git rev-parse -q --verify "HEAD:$n" || true)" ]; then cp "$f" "$n"; else echo "$n: the version on $branch stays"; fi
  done
  python3 tools/check_ca.py
  git add -A -- ca/
  if git diff --cached --quiet -- ca/; then echo "nothing left to save"; exit 0; fi
  git commit -q -m "Current affairs ${day:-lists}" -- ca/
done
echo "::error::could not push to $branch"
exit 1
