# ── Build ───────────────────────────────────────────────────────────
# Build the released node with the upstream recipe, k-nuth/docker-images
# kth/Dockerfile at 8a75ca809d2cb8b25d13c8f58a8b8ea0fc8a5b56 (#10: GCC 16.2,
# which kth requires since 1.6.0; #13: rpc=jsonrpc, the RPC backend option kth
# has taken since 1.6.0 in place of rpc=True). The official ghcr.io/k-nuth/kth
# image is built without the optional sv2, socks5, i2p, neutrino/wallet and zmq
# features, so the package builds kth itself from the pinned integration branch.
# Release checks validate the binary version and JSON-RPC on the official image
# and otherwise on this source build. No patch files are applied to the source
# tree. Differences from that recipe: the Conan upgrade below, without which it
# cannot build kth 1.5.0, the optional feature options, and building from the
# pinned fork commit.
#
# Cross-compiled with pure Go-style static linkage is not applicable; kth is C++,
# so this stage uses the project's own toolchain image to match the compile
# profile published on packages.kth.cash.
# kth refuses GCC older than 16.2 (k-nuth/kth#865): the GCC 16.2.0 toolchain image.
ARG TOOLCHAIN=kthnode/gcc16-ubuntu24.04@sha256:cde0d8a8b911ba290e4019fa4fac81723c7cae93cd864e509fd93a7c05d25dfe

# The official toolchain images are linux/amd64 only. Packing aarch64 and
# riscv64 s9pks reuses this image; StartOS runs it under qemu (emulateMissing).
FROM --platform=linux/amd64 ${TOOLCHAIN} AS kth-build

# kth release version WITHOUT the leading "v" (conan wants 1.3.0, not v1.3.0).
ARG KNUTH_VERSION=1.11.0
# This is a fork, not a Knuth release: CyberAshven/kth start9/knuth-integration,
# 4 upstream master commits past v1.11.0 plus 371 commits that upstream has not
# merged. They come from k-nuth/kth pull requests that are still open; README.md
# lists them.
# They include changes to block validation (CHIP-2025-03, #1107-#1110). Re-pin
# when upstream releases them.
ARG KNUTH_COMMIT=6c811660e435d88e121a65a9dbbee5e308aaee01
ARG CURRENCY=BCH
# Compile jobs; unset uses every CPU. Local builds cap it through the
# KTH_BUILD_JOBS environment variable (see buildArgs in the manifest).
ARG KTH_BUILD_JOBS=

# kthbuild is required to load the kth conan recipe. Conan is upgraded the same
# way kth's own CI does (ci_utils setup-conan: newest Conan 2): the pinned
# toolchain ships Conan 2.24.0, and kth 1.5.0 needs openssl/4.1.0, whose
# ConanCenter recipe requires Conan >= 2.25.
RUN pip install --no-cache-dir --upgrade "conan>=2.25,<3" "kthbuild>=4,<5"

# Build from the pinned fork commit. Upstream has not merged these features.
RUN git init /src \
 && git -C /src remote add origin https://github.com/CyberAshven/kth.git \
 && git -C /src fetch --depth 1 origin "${KNUTH_COMMIT}" \
 && git -C /src checkout --detach FETCH_HEAD \
 && test "$(git -C /src rev-parse HEAD)" = "${KNUTH_COMMIT}"

# `console=True` is deliberately NOT passed: it builds the per-module demo
# programs, and src/domain/console/main.cpp does not compile in v1.3.0. The node
# binary comes from src/node-exe under BUILD_NODE_EXE, which defaults ON.
# `tests=False` keeps the VMB test suite out of a source build.
# `rpc=jsonrpc` compiles in the JSON-RPC server (kth's default backend). The two
# boost options are the upstream recipe's, from its move to GCC 16.2.
# `sv2=True` compiles in Stratum V2; `socks5=True` compiles in the outbound
# SOCKS5 proxy used by Tor Routing; `i2p=True` compiles in the I2P SAM bridge
# client; `neutrino=True` and `wallet=True` compile in compact block filters
# and the node's own wallet/Electrum support (wallet requires neutrino);
# `zmq=True` compiles in BCHN-compatible ZeroMQ notifications.
RUN conan profile detect --force \
 && conan remote add kth https://packages.kth.cash/api/ --force \
 && cd /src \
 && conan install conanfile.py --version="${KNUTH_VERSION}" \
      ${KTH_BUILD_JOBS:+-c tools.build:jobs=${KTH_BUILD_JOBS}} \
      -of build --build=missing \
      -o "currency=${CURRENCY}" \
      -o "rpc=jsonrpc" \
      -o "sv2=True" \
      -o "socks5=True" \
      -o "i2p=True" \
      -o "neutrino=True" \
      -o "wallet=True" \
      -o "zmq=True" \
      -o "tests=False" \
      -o "utxoz/*:with_tests=False" \
      -o "utxoz/*:with_benchmarks=False" \
      -o "utxoz/*:with_large_benchmarks=False" \
      -o "boost/*:without_cobalt=True" \
      -o "boost/*:without_stacktrace_backtrace=True" \
      -s compiler.cppstd=23 \
 && cmake --preset conan-release \
      -DGLOBAL_BUILD=ON \
      -DENABLE_TEST=OFF \
      -DCMAKE_BUILD_TYPE=Release \
      -DKTH_WITH_SV2=ON \
      -DKTH_WITH_SOCKS5=ON \
      -DKTH_WITH_I2P=ON \
      -DKTH_WITH_NEUTRINO=ON \
      -DKTH_WITH_WALLET=ON \
      -DKTH_WITH_ZMQ=ON \
 && cmake --build --preset conan-release \
      ${KTH_BUILD_JOBS:+--parallel ${KTH_BUILD_JOBS}} \
      --target node-exe

# ── Runtime ─────────────────────────────────────────────────────────
FROM --platform=linux/amd64 ubuntu:24.04

# curl is used by the package health checks to reach the JSON-RPC interface;
# kth ships no RPC client CLI of its own.
RUN apt-get update && \
    apt-get install -y --no-install-recommends ca-certificates curl && \
    rm -rf /var/lib/apt/lists/* && \
    mkdir -p /data

# The node is compiled with GCC 16.2; ship its C++ runtime so the image does not
# depend on the base distro's older libstdc++ / libgcc ABI.
COPY --from=kth-build /usr/local/lib64/libstdc++.so.6* /opt/kth/lib/
COPY --from=kth-build /usr/local/lib64/libgcc_s.so.1*  /opt/kth/lib/
RUN echo /opt/kth/lib > /etc/ld.so.conf.d/kth.conf && ldconfig

COPY --from=kth-build /src/build/build/Release/src/node-exe/kth /usr/local/bin/kth

WORKDIR /data
VOLUME /data
# P2P and JSON-RPC (mainnet defaults; per-network ports are set in kth.cfg).
EXPOSE 8333 8332
ENTRYPOINT ["kth"]
