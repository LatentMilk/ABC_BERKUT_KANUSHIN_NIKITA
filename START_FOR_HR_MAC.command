#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "${SCRIPT_DIR}"

chmod +x hr_bootstrap.sh
./hr_bootstrap.sh

echo ""
echo "Done. Frontend: http://localhost:5173"
echo "Backend API: http://localhost:8000/api"
read -r -p "Press Enter to close..."
