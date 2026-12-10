# ── Build ───────────────────────────────────────────────────────────
# Build the released node with the upstream recipe, k-nuth/docker-images
# kth/Dockerfile at 8a75ca809d2cb8b25d13c8f58a8b8ea0fc8a5b56 (#10: GCC 16.2,
# which kth requires since 1.6.0; #13: rpc=jsonrpc, the RPC backend option kth
# has taken since 1.6.0 in place of rpc=True). The official ghcr.io/k-nuth/kth
# image is built without the sv2 option, so the package builds kth itself.
# Release checks validate the binary version and JSON-RPC on the official image
# and otherwise on this source build. No node patches are applied to the
# released binary. Two differences from that recipe: the Conan upgrade below,
# without which it cannot build kth 1.5.0, and the sv2 option.
#
# Cross-compiled with pure Go-style static linkage is not applicable; kth is C++,
# so this stage uses the project's own toolchain image to match the compile
# profile published on packages.kth.cash.
# kth refuses GCC older than 16.2 (k-nuth/kth#865): the GCC 16.2.0 toolchain image.
ARG TOOLCHAIN=kthnode/gcc16-ubuntu24.04@sha256:cde0d8a8b911ba290e4019fa4fac81723c7cae93cd864e509fd93a7c05d25dfe

# The official toolchain images are linux/amd64 only. Packing aarch64 and
# riscv64 s9pks reuses this image; StartOS runs it under qemu (emulateMissing).
# ── Chipnet backend build (TEST ONLY) ───────────────────────────────
# TEST ONLY, never on master or next. The StartOS chipnet test node runs the
# Stratum V2 Template Provider with Noise, the Mining Protocol server and the
# Job Declaration client against the BCH P2Pool pool. Those are open k-nuth/kth
# PRs (#807 Noise; #832, #833, #834, #881 Job Declaration; #993, #1005 Tor, I2P
# and route latency; #808 I2P), not in v1.10.0. CyberAshven/kth
# test/kth-chipnet-backend-1.10.0 is test/kth-chipnet-backend (5a1df475) with
# v1.10.0 merged in. Stratum V2, the SOCKS5 proxy and I2P sit behind Conan
# options, so this build turns all three on.
FROM --platform=linux/amd64 ${TOOLCHAIN} AS kth-jd-build

ARG JD_COMMIT=0260362bbcd53bc7f6aaceba8978cb09ce116a36
# The release the merge carries; conan takes it without the leading "v".
ARG KNUTH_VERSION=1.10.0
ARG CURRENCY=BCH
ARG KTH_BUILD_JOBS=

RUN pip install --no-cache-dir --upgrade "conan>=2.25,<3" "kthbuild>=4,<5"

WORKDIR /src/kth
RUN git clone --branch test/kth-chipnet-backend-1.10.0 --single-branch https://github.com/CyberAshven/kth.git . \
 && git checkout --detach ${JD_COMMIT}

RUN conan profile detect --force \
 && conan remote add kth https://packages.kth.cash/api/ --force \
 && conan install conanfile.py --version ${KNUTH_VERSION} -of build --build=missing \
      ${KTH_BUILD_JOBS:+-c tools.build:jobs=${KTH_BUILD_JOBS}} \
      -o "kth/*:currency=${CURRENCY}" \
      -o "kth/*:rpc=jsonrpc" \
      -o "kth/*:sv2=True" \
      -o "kth/*:socks5=True" \
      -o "kth/*:i2p=True" \
      -o "kth/*:tests=False" \
      -o "utxoz/*:with_tests=False" \
      -o "utxoz/*:with_benchmarks=False" \
      -o "utxoz/*:with_large_benchmarks=False" \
      -o "boost/*:without_cobalt=True" \
      -o "boost/*:without_stacktrace_backtrace=True" \
      -s compiler.cppstd=23 \
 && cmake --preset conan-release -DGLOBAL_BUILD=ON -DCMAKE_BUILD_TYPE=Release \
 && cmake --build --preset conan-release --target node-exe ${KTH_BUILD_JOBS:+--parallel ${KTH_BUILD_JOBS}} \
 && find build -type f -path '*/node-exe/*' -name kth -executable \
      -exec install -Dm755 {} /out/kth-jd \; \
 && test -x /out/kth-jd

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
COPY --from=kth-jd-build /usr/local/lib64/libstdc++.so.6* /opt/kth/lib/
COPY --from=kth-jd-build /usr/local/lib64/libgcc_s.so.1*  /opt/kth/lib/
RUN echo /opt/kth/lib > /etc/ld.so.conf.d/kth.conf && ldconfig

COPY --from=kth-jd-build /out/kth-jd /usr/local/bin/kth
COPY --from=kth-jd-build /out/kth-jd /usr/local/bin/kth-jd

WORKDIR /data
VOLUME /data
# P2P and JSON-RPC (mainnet defaults; per-network ports are set in kth.cfg).
EXPOSE 8333 8332
ENTRYPOINT ["kth"]
