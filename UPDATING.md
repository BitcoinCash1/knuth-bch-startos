# Updating Knuth

## Determining the upstream version

The daily workflow reports newer stable [Knuth releases](https://github.com/k-nuth/kth/releases). It does not change the package or publish new builds.

`KNUTH_COMMIT` in `Dockerfile` selects the source this package compiles from the
[Knuth integration fork](https://github.com/CyberAshven/kth). `KNUTH_VERSION` is the
base Knuth version passed to the build without the leading `v`; it does not select
the source.

## Applying the bump

1. Review the new upstream release and the changes in the integration fork on top of it.
2. Pin the reviewed fork commit in `KNUTH_COMMIT` and set `KNUTH_VERSION` to its base release.
3. Preserve any migration in `startos/versions/current.ts` in a historical version, then write the new `current.ts` and its release notes. Update the README and instructions if behavior changes.
4. Open a pull request. Tag and Release builds the package after it merges to `master`.

`scripts/auto-bump.sh` cannot bump a fork-pinned build: changing only the advertised version would leave the binary unchanged.
