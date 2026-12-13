#!/bin/bash
ao_repo="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec /bin/bash "$ao_repo/scripts/macos/command.sh" update
