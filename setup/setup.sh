#!/bin/bash
# Inside "Install Sagi.app": runs the normal Mac setup and writes what happens to a log, so the app can show it.
#   setup.sh <log file>
DIR="$(cd "$(dirname "$0")" && pwd)"
exec > "$1" 2>&1
/bin/bash "$DIR/install.sh"
echo "SAGI-EXIT $?"
