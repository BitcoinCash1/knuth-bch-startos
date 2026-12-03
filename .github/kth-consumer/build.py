"""Build and run consumer.cpp against the shared kth libraries of a build tree.

Runs in the kth toolchain image with the kth source at /src and its build
tree under /src/build. The compile flags are those of one file of the
blockchain library (compile_commands.json), so the consumer sees the same
headers and defines; it links only libblockchain.so and libinfrastructure.so
and runs. Exits non-zero on any failure.
"""
import glob
import json
import os
import shlex
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(HERE, "consumer.cpp")
OUT = os.path.join(HERE, "out")


def run(cmd, **kw):
    print("+", " ".join(shlex.quote(c) for c in cmd), flush=True)
    return subprocess.run(cmd, check=True, **kw)


def library(name):
    found = sorted(p for p in glob.glob(f"/src/build/**/lib{name}.so", recursive=True)
                   if os.path.isfile(p) or os.path.islink(p))
    if not found:
        sys.exit(f"no lib{name}.so in the build tree: not a shared build")
    return os.path.realpath(found[0])


def main():
    os.makedirs(OUT, exist_ok=True)
    dbs = glob.glob("/src/build/**/compile_commands.json", recursive=True)
    if not dbs:
        sys.exit("no compile_commands.json in the build tree")
    entries = json.load(open(dbs[0], encoding="utf-8"))
    entry = next(e for e in entries
                 if "/src/blockchain/src/" in e["file"] and e["file"].endswith(".cpp"))
    args = entry.get("arguments") or shlex.split(entry["command"])
    if os.path.basename(args[0]) == "ccache":
        args = args[1:]
    flags, skip = [], False
    for a in args[1:]:
        if skip:
            skip = False
            continue
        if a in ("-o", "-MF", "-MT", "-MQ"):
            skip = True
            continue
        if a in ("-c", "-MD", "-MMD") or a == entry["file"] or os.path.basename(a) == os.path.basename(entry["file"]):
            continue
        if a.startswith("-D") and a.endswith("_EXPORTS"):
            continue
        flags.append(a)
    compiler = args[0]
    obj = os.path.join(OUT, "consumer.o")
    exe = os.path.join(OUT, "consumer")
    run([compiler, *flags, "-c", SOURCE, "-o", obj], cwd=entry["directory"])

    blockchain = library("blockchain")
    infrastructure = library("infrastructure")
    lib_dirs = sorted({os.path.dirname(os.path.realpath(p))
                       for p in glob.glob("/src/build/**/lib*.so", recursive=True)})
    link = [compiler, obj, "-o", exe, blockchain, infrastructure, "-pthread"]
    link += [f"-Wl,-rpath,{d}" for d in lib_dirs]
    link += [f"-Wl,-rpath-link,{d}" for d in lib_dirs]
    run(link)

    run(["readelf", "-d", exe])
    run([exe])
    run(["ldd", exe])

    nm = subprocess.run(["nm", "-D", "--defined-only", infrastructure],
                        check=True, capture_output=True, text=True).stdout
    defs = [l for l in nm.splitlines() if "variable_uint_size" in l]
    print(f"{os.path.basename(infrastructure)}: {len(defs)} exported definition(s) of variable_uint_size")
    for l in defs:
        print("  ", l)
    if len(defs) != 1:
        sys.exit("expected exactly one")
    print("consumer ok")


if __name__ == "__main__":
    main()
