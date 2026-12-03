#!/bin/bash
# Turns a to-harbor.cjs build into a LOCAL SMOKE copy for this sandbox: apt via the HTTPS proxy with its CA, host-network
# image build, and a cache-only judge in the verifier. Usage: smoke-prep.sh BUILD_DIR SMOKE_DIR JUDGE_CACHE
set -euo pipefail
src=$1; dst=$2; cache=$3
rm -rf "$dst"; cp -a "$src" "$dst"; cd "$dst"
cp /root/.ccr/ca-bundle.crt environment/ccr-ca.crt
cp "$cache" tests/judge-cache.json
python3 - <<'PY'
anchor='FROM node@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb\n'
s=open('environment/Dockerfile').read(); assert anchor in s
s=s.replace(anchor, anchor+"""
# LOCAL SMOKE TEST ONLY (not in the package): this sandbox reaches the network only through an HTTPS proxy with its own CA.
COPY ccr-ca.crt /etc/ccr-ca.crt
RUN sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources \\
 && echo 'Acquire::https::CAInfo "/etc/ccr-ca.crt";' > /etc/apt/apt.conf.d/99ccr
""")
open('environment/Dockerfile','w').write(s)
open('environment/docker-compose.yaml','w').write("""# LOCAL SMOKE TEST ONLY (not in the package): build on the host network so apt reaches the sandbox proxy.
services:
  main:
    build:
      network: host
      args:
        HTTPS_PROXY: http://127.0.0.1:34357  # this sandbox's proxy port at the time (later runs: 40145)
        https_proxy: http://127.0.0.1:34357  # this sandbox's proxy port at the time (later runs: 40145)
""")
t=open('task.toml').read(); a='[verifier]\nenvironment_mode = "separate"\n'; assert a in t
t=t.replace(a, a+'# LOCAL SMOKE TEST ONLY: judge answers come from the cached development check; a cache miss fails the verifier.\nenv = { PALE_JUDGE_BACKEND = "cache-only", PALE_JUDGE_CACHE = "/tests/judge-cache.json" }\n',1)
open('task.toml','w').write(t)
PY
echo "smoke copy: $dst"
