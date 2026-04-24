#!/usr/bin/env sh
set -e

python manage.py migrate
python manage.py seed_vehicles
python manage.py collectstatic --noinput || true
gunicorn config.asgi:application -k uvicorn.workers.UvicornWorker --bind 0.0.0.0:8000
