#!/usr/bin/env bash
# Update-Knopf der Docker-Version: install, run oder uninstall. Der Ablauf ist in allen Spidi-Spielen gleich
# und kommt aus dem Spidi Kit (scripts/kit/update-docker.sh), hier stehen nur die Werte dieses Spiels.
set -euo pipefail

TITLE='Spidi Flight'
NAME=spidi-flight
PORT=8093
HOST_PORT='SPIDI_FLIGHT_PORT 8093'

. "$(dirname "${BASH_SOURCE[0]}")/kit/update-docker.sh"
