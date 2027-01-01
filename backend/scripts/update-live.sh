#!/bin/bash
# Updates the live shop from GitHub (branch main).
#   bash ~/update-live.sh           update
#   bash ~/update-live.sh --check   only build and check the new version; the live shop is not touched
#   bash ~/update-live.sh --back    go back to the version before the last update
# The new version is built in a separate folder first. If the shop does not answer afterwards, the old version returns.
SITE=${SITE:-https://papyron.co.in}; APP=${APP:-$HOME/papyron-live}; DATA=${DATA:-$HOME/papyron-live-data}
NEXT=$APP-next; PREV=$APP-previous; LOG=$DATA/update.log; MODE=${1:-update}; TRIES=${TRIES:-12}
[ -d /opt/cpanel/ea-nodejs22/bin ] && export PATH=/opt/cpanel/ea-nodejs22/bin:$PATH
export GIT_TERMINAL_PROMPT=0; umask 022
say() { echo "$*"; echo "$(date '+%F %T') $*" >> "$LOG"; }
clean() { git -C "$APP" worktree remove --force "$NEXT" >> "$LOG" 2>&1; rm -rf "$NEXT"; git -C "$APP" worktree prune; }
stop() { say "STOPPED: $*"; say "The live shop was not changed. Details: $LOG"; clean; exit 1; }
restart() { mkdir -p "$APP/backend/tmp"; touch "$APP/backend/tmp/restart.txt"; }
# the shop is well when it answers, has products, and shows the website files that are in the folder
well() {
  local js n; js=$(grep -oE '/static/index-[A-Za-z0-9_-]+\.js' "$APP/frontend/dist/index.html" | head -1); [ -n "$js" ] || return 1
  sleep "${WAIT:-12}"   # the server notices a restart only after about 10 seconds
  for ((n = 0; n < TRIES; n++)); do
    sleep 3
    curl -fsS -m 25 "$SITE/api/health" 2>> "$LOG" | grep -q '"ok":true' || continue
    curl -fsS -m 25 "$SITE/api/catalog" 2>> "$LOG" | grep -q '"products":\[{' || continue
    curl -fsS -m 25 "$SITE/" 2>> "$LOG" | grep -qF "$js" || continue
    curl -fsS -m 25 -o /dev/null "$SITE$js" 2>> "$LOG" && return 0
  done; return 1
}
# puts back the code, packages and website files kept in $PREV
back() {
  local old; old=$(cat "$PREV/version") || return 1
  [ -d "$PREV/node_modules" ] && [ -d "$PREV/dist" ] || return 1
  git -C "$APP" reset --keep "$old" >> "$LOG" 2>&1 || return 1
  rm -rf "$APP/backend/node_modules" "$APP/frontend/dist"
  mv "$PREV/node_modules" "$APP/backend/node_modules" && mv "$PREV/dist" "$APP/frontend/dist" || return 1
  rm -rf "$PREV"; restart
}

mkdir -p "$DATA"; exec 9> "$DATA/update.lock"; flock -n 9 || { echo "STOPPED: an update is already running."; exit 1; }
case $MODE in update|--check|--back) ;; *) echo "Use: bash ~/update-live.sh [--check | --back]"; exit 1;; esac
cd "$APP" && [ -f backend/.env ] || { echo "STOPPED: the live shop was not found in $APP"; exit 1; }
[ -z "$(git status --porcelain --untracked-files=no)" ] || { say "STOPPED: files in $APP were changed by hand, so an update could lose them:"; git status --short --untracked-files=no; exit 1; }

if [ "$MODE" = --back ]; then
  [ -f "$PREV/version" ] || { say "STOPPED: no earlier version is kept."; exit 1; }
  trap '' INT HUP TERM
  say "Going back to version $(cut -c1-7 "$PREV/version")..."
  back || { say "STOPPED: could not go back. Details: $LOG"; exit 1; }
  well && { say "DONE: the shop runs version $(git rev-parse --short HEAD) again."; exit 0; }
  say "PROBLEM: the shop does not answer correctly. Details: $LOG"; exit 1
fi

[ "$(git branch --show-current)" = main ] || { say "STOPPED: the live folder is not on the branch main."; exit 1; }
say "Looking for a new version on GitHub..."
git fetch -q origin main 2>> "$LOG" || { say "STOPPED: GitHub could not be reached."; exit 1; }
OLD=$(git rev-parse HEAD); NEW=$(git rev-parse FETCH_HEAD)
if [ "$OLD" = "$NEW" ]; then say "Already up to date (version ${OLD:0:7})."; [ "$MODE" = --check ] || exit 0
else
  git merge-base --is-ancestor "$OLD" "$NEW" || { say "STOPPED: GitHub's main does not continue from the live version (${OLD:0:7})."; exit 1; }
  echo "New since ${OLD:0:7}:"; git log --format='  %h %ad %s' --date=short "$OLD..$NEW" | cut -c1-110 | head -20
fi

say "Building version ${NEW:0:7} in a separate folder (a few minutes, the shop stays online)..."
clean; git worktree add -q --detach "$NEXT" "$NEW" >> "$LOG" 2>&1 || stop "the new version could not be unpacked"
# one after the other and with the lowest priority: the shop (and the other customers of this server) go first
( cd "$NEXT/backend" && nice -n 19 npm ci --include=dev && nice -n 19 npx prisma generate ) >> "$LOG" 2>&1 || stop "the shop's packages could not be installed"
( cd "$NEXT/frontend" && nice -n 19 npm ci --include=dev && NODE_ENV=production nice -n 19 npm run build ) >> "$LOG" 2>&1 || stop "the website could not be built"
[ -s "$NEXT/frontend/dist/index.html" ] && [ -d "$NEXT/backend/node_modules" ] || stop "the build is incomplete"
grep -qsl 'React DevTools' "$NEXT"/frontend/dist/static/*.js && stop "the website was built in slow development mode"
say "Build is good."
[ "$MODE" = --check ] && { clean; say "CHECK DONE. The live shop was not changed."; exit 0; }

say "Making a backup..."
MARK=$(mktemp "$DATA/.mark-XXXXXX"); sleep 1
( cd "$APP/backend" && node scripts/jobs.js --backup ) >> "$LOG" 2>&1
SAVED=$(find "$DATA/backups" -name '*.papb' -newer "$MARK" 2>/dev/null | head -1); rm -f "$MARK"
[ -n "$SAVED" ] || stop "the backup did not work"
say "Backup saved: $SAVED"
cp -p "$APP/backend/.env" "$NEXT/backend/.env" && chmod 600 "$NEXT/backend/.env" || stop "the settings could not be read"
# opened and read in full before the database is changed
( cd "$NEXT/backend" && node --env-file=.env scripts/check-backup.js "$SAVED" ) 2>> "$LOG" | tee -a "$LOG" | grep "^GOOD" || stop "the backup could not be opened, so the database was left alone"
( cd "$NEXT/backend" && npx prisma migrate deploy ) >> "$LOG" 2>&1 || stop "the database update failed. The backup above holds the data"

say "Switching to the new version..."
trap '' INT HUP TERM   # closing the terminal must not leave the shop half switched
rm -rf "$PREV"; mkdir -p "$PREV"
cp -al "$APP/backend/node_modules" "$PREV/node_modules" 2>> "$LOG" && cp -a "$APP/frontend/dist" "$PREV/dist" 2>> "$LOG" && echo "$OLD" > "$PREV/version" || { rm -rf "$PREV"; stop "the present version could not be kept (disk full?)"; }
# pages that are open in a visitor's browser still ask for the old website files, so those stay available
cp -an "$APP"/frontend/dist/static/. "$NEXT/frontend/dist/static/" 2>> "$LOG"
if git merge -q --ff-only "$NEW" >> "$LOG" 2>&1 &&
   rm -rf "$APP/backend/node_modules" "$APP/frontend/dist" &&
   mv "$NEXT/backend/node_modules" "$APP/backend/node_modules" && mv "$NEXT/frontend/dist" "$APP/frontend/dist" &&
   restart && well; then
  clean; say "DONE: $SITE now runs version ${NEW:0:7}. To undo: bash ~/update-live.sh --back"; exit 0
fi
say "The new version did not work. Going back to ${OLD:0:7}..."
if back && well; then clean; say "STOPPED: the old version ${OLD:0:7} is running again. Details: $LOG"; exit 1; fi
clean; say "PROBLEM: the shop needs help. Details: $LOG"; exit 2
