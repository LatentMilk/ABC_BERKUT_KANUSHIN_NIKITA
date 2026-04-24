#!/usr/bin/env bash
set -euo pipefail

BUILD_FLAG="${1:-}"
DETACH_FLAG="${2:-}"

if [[ ! -f ".env" && -f ".env.example" ]]; then
  cp ".env.example" ".env"
  echo "Created .env from .env.example"
fi

if [[ "${BUILD_FLAG}" == "-d" || "${BUILD_FLAG}" == "--detach" ]]; then
  DETACH_FLAG="${BUILD_FLAG}"
  BUILD_FLAG=""
fi

compose_args=("up")
if [[ "${BUILD_FLAG}" == "--build" || "${BUILD_FLAG}" == "-b" ]]; then
  compose_args+=("--build")
fi
if [[ "${DETACH_FLAG}" == "--detach" || "${DETACH_FLAG}" == "-d" ]]; then
  compose_args+=("-d")
fi

echo "Running: docker compose ${compose_args[*]}"
docker compose "${compose_args[@]}"

if [[ " ${compose_args[*]} " == *" -d "* ]]; then
  echo "Stack started in background."
  echo "Frontend: http://localhost:5173"
  echo "Backend API: http://localhost:8000/api"
fi
