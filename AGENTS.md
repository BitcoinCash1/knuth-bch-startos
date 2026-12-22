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

- **`KNUTH_COMMIT` selects the source; `KNUTH_VERSION` only labels the build.** An RPC check against the official image does not verify the integration fork.
- **The node and toolchain images are `linux/amd64` only.** The aarch64 and riscv64 s9pks carry the same amd64 image and StartOS runs it under emulation (`emulateMissing: true`). `ARCHES` keeps `arm` and `riscv`; these are not native node builds.
- **`--init_run` initializes only an absent chain directory.** Keep default persistent identities outside those directories. Never erase an incompatible database automatically.
- **kth 1.3.0 renamed its config keys and `db_mode` values** (`network.*` → `net.*`, `database.*` → `db.*`, `blockchain.*` → `chain.*`; `db_mode` is `full|blocks|pruned`). kth ignores unknown keys instead of rejecting them, so a wrong key silently falls back to kth's default, while a wrong `db_mode` value crash-loops the node. Check every key against the upstream release when touching `startos/fileModels/knuth.conf.ts`.
- **Do not add a JSON-RPC sidecar.** A missing or incompatible method belongs in the node. A readiness check is not proof of client compatibility.
- **Sync health is based on the native validated tip.** Any block/header gap stays loading. Public networks require fresh positive peer status and a readable recent tip; RPC disabled or unreadable means sync is unverifiable. Stored `fullySynced` is historical and is not a current health signal. The package adds no transaction-size cap; consensus and relay policy come from the selected node binary.
- **Each network keeps its own data directory and hosts file under `/data`.** kth writes its hosts file to the working directory unless told otherwise, which is outside the volume.
- **`peerInterfaceId`, `rpcInterfaceId` and `sv2InterfaceId` in `startos/utils.ts` are what dependents connect to.** Keep them stable.
- **`TARGETS := arches` keeps emulated artifacts on the x86 runner.** An `arm` matrix target would compile the x86 binary under emulation on ARM.
- **`public/rpc/rpc.json` is a contract with dependents.** Fulcrum BCH, BCH Explorer and the pools read `network`, `rpcUser` and `rpcPassword` from it with Bitcoin Cash Node's schema and gate on `knuth-bch >=1.10.0:1`; keep the field names, and keep `store.json` too, which older dependents still read from `main`.

## Repository conventions

- **Branches:** Release changes enter `master` through reviewed pull requests.
  Start9's Sync Next workflow mirrors `master` into `next`.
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
  aligned with the template. Keep historical migrations when updating the
  version graph.
