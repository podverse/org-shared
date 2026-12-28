#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"

cd "${ROOT}"
node --test sandbox/tests/*.test.mjs
python3 -m unittest discover -s sandbox/tests -p 'test_*.py' -v
