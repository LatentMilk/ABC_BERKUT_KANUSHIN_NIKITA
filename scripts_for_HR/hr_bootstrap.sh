#!/usr/bin/env bash
set -euo pipefail

DETACH=true
BUILD=true
REPO_URL="https://github.com/LatentMilk/ABC_BERKUT_KANUSHIN_NIKITA.git"
TARGET_DIR="ABC_BERKUT_KANUSHIN_NIKITA"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --foreground)
      DETACH=false
      shift
      ;;
    --no-build)
      BUILD=false
      shift
      ;;
    --repo)
      REPO_URL="${2:?missing repo url}"
      shift 2
      ;;
    --dir)
      TARGET_DIR="${2:?missing target dir}"
      shift 2
      ;;
    *)
      echo "Unknown option: $1"
      echo "Usage: ./hr_bootstrap.sh [--foreground] [--no-build] [--repo URL] [--dir PATH]"
      exit 1
      ;;
  esac
done

if [[ -d "${TARGET_DIR}" ]]; then
  echo "Directory '${TARGET_DIR}' already exists. Using it."
else
  echo "Cloning ${REPO_URL} into ${TARGET_DIR}..."
  git clone "${REPO_URL}" "${TARGET_DIR}"
fi

cd "${TARGET_DIR}"
if [[ ! -f ".env" && -f ".env.example" ]]; then
  cp ".env.example" ".env"
  echo "Created .env from .env.example"
fi
chmod +x run.sh

RUN_ARGS=()
if [[ "${BUILD}" == true ]]; then
  RUN_ARGS+=("--build")
fi
if [[ "${DETACH}" == true ]]; then
  RUN_ARGS+=("--detach")
fi

echo "Starting stack: ./run.sh ${RUN_ARGS[*]}"
./run.sh "${RUN_ARGS[@]}"
