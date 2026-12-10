#!/usr/bin/env bash
# TEST ONLY. Keeps a build product in the registry as a FROM-scratch image
# holding one file, so every branch of this repo can reuse it: unlike the
# actions cache, an image is not scoped to the branch that made it and does
# not expire after a week unused.
#
#   ci_image_cache.sh get <ref> <dir> [file]
#       Extract the image's tarball (/payload.tgz) into <dir>. With [file],
#       copy that file out of the image into <dir> instead, unpacked.
#       Exit 1 when the image is not there.
#   ci_image_cache.sh put <ref> <dir> <path>...
#       Tar <path>... (relative to <dir>) into /payload.tgz and push <ref>.
#   ci_image_cache.sh put-file <ref> <file> <name>
#       Push <file> as /<name>.
#   ci_image_cache.sh put-dir <ref> <dir>
#       Push each file in <dir> as /<its name>, for get with [file].
#
# A put never fails the job: the product is rebuilt next time.
set -euo pipefail

cmd=$1
ref=$2
shift 2

label_args=(
  --label "org.opencontainers.image.source=${GITHUB_SERVER_URL:-https://github.com}/${GITHUB_REPOSITORY:-BitcoinCash1/knuth-bch-startos}"
  --label "org.opencontainers.image.description=TEST ONLY build product for the e2e workflows"
)

push_dir() {
  local work=$1
  if docker build --quiet --platform linux/amd64 "${label_args[@]}" -t "$ref" "$work" >/dev/null \
    && docker push --quiet "$ref" >/dev/null; then
    echo "kept $ref"
  else
    echo "could not keep $ref; the next run builds it again"
  fi
  docker rmi "$ref" >/dev/null 2>&1 || true
}

case $cmd in
  get)
    dir=$1
    file=${2:-}
    if ! docker pull --quiet --platform linux/amd64 "$ref" >/dev/null 2>&1; then
      echo "no $ref"
      exit 1
    fi
    id=$(docker create --platform linux/amd64 "$ref" /x)
    trap 'docker rm "$id" >/dev/null 2>&1 || true; docker rmi "$ref" >/dev/null 2>&1 || true' EXIT
    mkdir -p "$dir"
    if [ -n "$file" ]; then
      docker cp "$id:/$file" "$dir/$file"
    else
      docker cp "$id:/payload.tgz" - | tar -xO | tar -xz -C "$dir"
    fi
    echo "restored $ref"
    ;;
  put)
    dir=$1
    shift
    work=$(mktemp -d)
    trap 'rm -rf "$work"' EXIT
    tar -czf "$work/payload.tgz" -C "$dir" "$@"
    printf 'FROM scratch\nCOPY payload.tgz /payload.tgz\n' > "$work/Dockerfile"
    push_dir "$work"
    ;;
  put-file)
    file=$1
    name=$2
    work=$(mktemp -d)
    trap 'rm -rf "$work"' EXIT
    cp "$file" "$work/$name"
    printf 'FROM scratch\nCOPY %s /%s\n' "$name" "$name" > "$work/Dockerfile"
    push_dir "$work"
    ;;
  put-dir)
    src=$1
    work=$(mktemp -d)
    trap 'rm -rf "$work"' EXIT
    cp "$src"/* "$work/"
    printf 'FROM scratch\nCOPY . /\n' > "$work/Dockerfile"
    push_dir "$work"
    ;;
  *)
    echo "usage: $0 get|put|put-file|put-dir ..." >&2
    exit 2
    ;;
esac
