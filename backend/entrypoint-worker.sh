#!/usr/bin/env sh
set -e

python manage.py migrate
celery -A config worker -l info
