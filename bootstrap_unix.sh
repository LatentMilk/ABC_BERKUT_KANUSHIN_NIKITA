#!/usr/bin/env bash
set -euo pipefail

REPO_URL="${1:-https://github.com/LatentMilk/ABC_BERKUT_KANUSHIN_NIKITA.git}"
TARGET_DIR="${2:-ABC_BERKUT_KANUSHIN_NIKITA}"

if [[ -d "${TARGET_DIR}" ]]; then
  echo "Directory '${TARGET_DIR}' already exists."
  echo "Using existing directory."
else
  echo "Cloning repository: ${REPO_URL}"
  git clone "${REPO_URL}" "${TARGET_DIR}"
fi

cd "${TARGET_DIR}"
chmod +x run.sh

echo "Starting stack with build..."
./run.sh --build --detach

echo ""
echo "Done."
echo "Frontend: http://localhost:5173"
echo "Backend API: http://localhost:8000/api"
