#!/usr/bin/env sh
set -e

python manage.py migrate
python manage.py seed_vehicles
celery -A config beat -l info
