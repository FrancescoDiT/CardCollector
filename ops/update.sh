#!/bin/sh
# Updates the server. From the folder of the repository: sh ops/update.sh
# GitHub gives the files and the image that it has made from them. Until that image is there, nothing changes.
# `sh ops/update.sh tag` only writes in .env which image goes with the files that are here, for example in a new clone.
set -eu
image=ghcr.io/francescodit/cardcollector
command -v git >/dev/null || git() { docker run --rm -v "$PWD:/git" alpine/git:2.56.1 "$@"; }

image_of() { git log -1 --format=%H "$1" -- app; }   # the last commit that changed the app is the tag of its image
write_tag() {
  (umask 077; { grep -v '^APP_TAG=' .env; echo "APP_TAG=$APP_TAG"; } > .env.new)
  mv .env.new .env
}

update() {   # a function is read whole before it starts, and `git merge` can replace this file
  grep -q '^APP_TAG=.' .env || { echo "For the first start: sh ops/update.sh tag, then docker compose up -d" >&2; exit 1; }
  git fetch -q origin main
  APP_TAG=$(image_of origin/main)
  export APP_TAG
  docker pull -q "$image:$APP_TAG" || { echo "GitHub does not give the image of $APP_TAG. Nothing has changed." >&2; exit 1; }

  docker compose run --rm --no-deps backup update   # before the new files, or the new migrations would run first
  git merge -q --ff-only origin/main
  write_tag

  docker compose pull -q   # what else is new, while the app still answers
  docker compose stop $(docker compose config --services | grep -xE 'app|jobs')   # a long import would keep the migrations waiting
  docker compose up -d || {
    echo "The start has failed, and the app is off. \`docker compose logs migrate\` says why. ops/README.md says how to go back." >&2
    echo "The data of before the update are in the last folder of backups/updates." >&2
    exit 1
  }
  docker compose restart backup prices   # `up -d` does not start them again when only their script in ops/ has changed
  docker image prune -af --filter label=org.opencontainers.image.source=https://github.com/FrancescoDiT/CardCollector --filter until=720h
}

case $(git remote get-url origin) in
  *github.com*) ;;
  *)
    echo "This folder does not come from GitHub, and only the commits of GitHub have an image. Nothing has changed." >&2
    echo "On the server, as in ops/README.md: git clone https://github.com/FrancescoDiT/CardCollector.git repo" >&2
    exit 1 ;;
esac
case "${1:-}" in
  "") update ;;
  tag) APP_TAG=$(image_of HEAD); write_tag ;;
  *) echo "usage: sh ops/update.sh [tag]" >&2; exit 2 ;;
esac
exit
