# AGENTS.md

This is a StartOS service-package repository — it builds a `.s9pk` for StartOS.

Develop it inside a StartOS packaging workspace created by `start-cli s9pk init-workspace`,
which provides the packaging guide and agent context one level up. If you're reading this in a
bare clone with no workspace, the full guide is at <https://docs.start9.com/packaging>.

**Start every task at the recipe index** — `../start-technologies/projects/start-sdk/docs/src/recipes.md`
(or <https://docs.start9.com/packaging/recipes.html>). It maps an intent ("prompt the user to create
admin credentials", "expose a web UI") to the constructs, the reference pages, and a named production
package to copy. Find the recipe before you read this package's neighbours: a package you reach by
grepping may be non-conformant, and the recipe outranks it.

Freshly scaffolded? Work the
[New Package Checklist](../start-technologies/projects/start-sdk/docs/src/new-package-checklist.md)
(or <https://docs.start9.com/packaging/new-package-checklist.html>) from top to bottom. It is a
guide page, not a file in this repo — read it, don't copy it in.

Keep `README.md` (technical reference for an AI support or administering agent) and
`instructions.md` (end-user docs) in sync with your changes.

**Bugs and feature requests are GitHub issues on this repo** — file them as you find them.
Don't record work in the repo instead: no `TODO.md`, no `NOTES.md`, no `PLAN.md`. What you
verified, tried, and decided belongs in the commit message and the PR body.

## This repo

- **The released kth binary is built from the merged upstream Docker recipe plus the `sv2` option, with no node patches.** `Dockerfile` follows `k-nuth/docker-images` commit `8a75ca809d2cb8b25d13c8f58a8b8ea0fc8a5b56` (`kth/Dockerfile`), including the pinned GCC 16.2 toolchain, `rpc=jsonrpc`, `tests=False` and its two boost options. kth 1.6.0 and later need GCC 16.2 and take `rpc` as a backend name (`jsonrpc`, `grpc`, `capnproto`, `none`) instead of `True`. Two build differences: Conan is upgraded to the newest 2.x in the build stage (as kth's CI does), because the toolchain's Conan 2.24.0 cannot load the `openssl/4.1.0` recipe kth 1.5.0 requires (needs >= 2.25); and `sv2=True` compiles in the Stratum V2 Template Provider, which the official `ghcr.io/k-nuth/kth` image leaves out, so do not switch to that image. Upstream's Template Provider is plaintext only (`sv2.enabled`, `sv2.bind`, `sv2.port`); Noise, the mining server and the Job Declaration client are unmerged upstream PRs and do not belong on `master`. No build has `hybrid_signatures`, so kth refuses a `fork.peano_activation_time` date. `scripts/check-upstream-image.sh` tries the official image before building locally for its version/RPC check.
- **The node and toolchain images are `linux/amd64` only.** The aarch64 and riscv64 s9pks carry the same amd64 image and StartOS runs it under emulation (`emulateMissing: true`). `ARCHES` keeps `arm` and `riscv`; these are not native node builds.
- **Knuth 1.5.0 and later require a fresh database when coming from 1.4.x or older.** 1.4.0 changed the UTXO-Z format, and 1.5.0 moved kth to LMDB 1.0 (k-nuth/kth `7494423`), which rejects an older database with "Error opening LMDB environment: -30793". Stop the old node and use Rebuild Blockchain Database for the active network before starting the new version. The action preserves settings and RPC credentials. Repeat for each older network database before using it; never silently reuse an incompatible database or claim a version bump performs a migration.
- **`--init_run` initializes only an absent chain directory.** Keep persistent identities (I2P key, Stratum V2 keys) outside those directories: Rebuild deletes them and backups exclude them. `nodeIdentityFiles` in `startos/utils.ts` lists the paths.
- **kth 1.3.0 renamed its config keys and `db_mode` values** (`network.*` → `net.*`, `database.*` → `db.*`, `blockchain.*` → `chain.*`; `db_mode` is `full|blocks|pruned`). kth ignores unknown keys instead of rejecting them, so a wrong key silently falls back to kth's default, while a wrong `db_mode` value crash-loops the node. Check every key against the upstream release when touching `startos/fileModels/knuth.conf.ts`.
- **kth serves JSON-RPC itself on the per-network public port (`rpc.bind 0.0.0.0`).** No proxy or sidecar sits between kth and its clients, and none may be added: a missing or incompatible method is fixed upstream in k-nuth/kth. A build or readiness check is not evidence of full mining, indexer, or explorer compatibility.
- **Sync health is based on the native validated tip.** Any block/header gap stays loading. Public networks require fresh positive peer status and a readable recent tip; RPC disabled or unreadable means sync is unverifiable. Stored `fullySynced` is historical and is not a current health signal. The package adds no transaction-size cap; consensus and relay policy come from the selected node binary.
- **Each network keeps its own data directory and hosts file under `/data`.** kth writes its hosts file to the working directory unless told otherwise, which is outside the volume.
- **`peerInterfaceId`, `rpcInterfaceId` and `sv2InterfaceId` in `startos/utils.ts` are what dependents connect to.** Keep them stable.
- **Release checks precede pin edits.** The daily updater on `master` checks only newer stable upstream versions, validates the binary and a running loopback RPC server, then updates matching version pins and pushes them to `master` with the deploy key, which starts Tag and Release. Failed checks preserve the pins; subsequent runs retry a missing package release. Release tags are immutable. Tag and Release must install `start-cli` through `Start9Labs/start-technologies/.github/actions/setup-build-env@master` (newest release): the old `start9labs/shared-workflows` action pins start-cli 0.4.0-beta.9, which cannot pack the `emulateMissing` image for aarch64/riscv64. A version that already has a release is not rebuilt, and dispatches queue behind a running build instead of cancelling it. Manual Build dispatch also works on draft PR branches and uploads signed sideload artifacts with checksums without publishing a release. The SDK is pinned to 4.1.0; `package.json` keeps the `check` and `build` scripts because `validate.yml` runs them.
- **`public/rpc/rpc.json` is a contract with dependents.** Fulcrum BCH, BCH Explorer and the pools read `network`, `rpcUser` and `rpcPassword` from it with Bitcoin Cash Node's schema and gate on `knuth-bch >=1.10.0:1`; keep the field names, and keep `store.json` too, which older dependents still read from `main`.

## Repository conventions

This repo is the original the Start9-Community copy is imported from. Keep it a
near-replica of that copy: every difference must be one of those listed below.
- **Syncing with Start9-Community:** `git merge` their `master` into ours, never
  rebase or force-push. Take their side for packaging, layout, docs and CI;
  keep only the deliberate differences below.
- **Branches:** `master` is released — every push to it runs Tag and Release,
  including the upstream bot's auto-bump, which pushes with the
  `AUTO_BUMP_DEPLOY_KEY` deploy key because the ruleset blocks other direct pushes.
  `next` is kept on purpose: Start9's Sync Next workflow mirrors `master` into
  it, so do not delete it.
- **Versions:** `<upstream>:<revision>` in the single `startos/versions/current.ts`.
  Never change the upstream part by hand; a new upstream starts at `:0` (the
  auto-bump does this). The revision is bumped only when the maintainer
  decides — never for alignment, template, docs, CI or archive changes. `ALLOW_DOWNGRADE` stays `false` unless a
  release is known to be reversible.
- **`assets/` vs `archive/`:** `assets/` is packed into the s9pk as a whole, so
  it holds only `.gitkeep` unless the service reads a file at runtime.
  `archive/` holds reference material (`ABOUT.md`, logos, picture variants) and
  is not packed. Never delete anything in `archive/`.
- **What StartOS shows:** name from `title` in `startos/manifest/index.ts`,
  description and About text from `description.short`/`description.long` in
  the same file, Instructions tab from `instructions.md` (required), logo from
  `icon.svg`.
- **Commit and PR hygiene:** no session links, `Co-Authored-By` trailers or
  "Generated with" footers in commit messages, PR descriptions or comments.
  The Session Link Guard workflow fails any PR or push that carries one.
  Commits are authored by the maintainer, and all repository text (code
  comments, docs, commit messages, PR text) is written in the maintainer's
  voice, without naming the tools used to produce it.
- **Toolchain:** always follow the latest Start9 tooling — the newest
  `@start9labs/start-sdk` on npm (pinned exactly, with the `overrides` entry),
  the newest `start-cli` release, and the latest `Start9Labs/hello-world-startos`
  template. Its boilerplate files (workflows, `Makefile`, `tsconfig.json`,
  `.gitignore`, `.dockerignore`, `CLAUDE.md`, `startos/index.ts`,
  `startos/sdk.ts`, `startos/i18n/index.ts`, `startos/versions/index.ts`) stay
  byte-identical to it unless a difference is listed below. When the template,
  SDK or CLI moves, update every package. Where the template and the
  Start9-Community copy disagree, the template wins.
- **Deliberate differences from Start9-Community:** the template layout itself (Start9-Community's copy still has the older one); translations in `startos/i18n/` (Spanish, German, Polish and French, as in the hello-world template; Start9-Community's copy has none; release notes stay a plain string because `tagAndRelease.yml` reads them with `jq -r`); `ALLOW_DOWNGRADE` in `current.ts`; the older `startos/versions/v*.ts` files kept in `versions/index.ts` so every upgrade path runs the same migrations (`1.3.0:1` carries settings over the kth 1.3.0 key renames, `1.3.0:2` moves each network to its own data directory); `ARCHES := x86 arm riscv` in the `Makefile`; the maintainer's own automation: `check-upstream.yml` + `scripts/auto-bump.sh` + `scripts/check-upstream-image.sh` (daily upstream checks and prevalidated version bumps), the package's `tagAndRelease.yml` (signed build and GitHub release), and the manual sideload job in `build.yml`; `dependabot.yml`; `session-link-guard.yml`; `archive/`; the matching README note.
