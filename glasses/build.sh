#!/bin/sh
# Puts the glasses page and Even's kit into one file, www/g2.js. Needs Node.
set -e; cd "$(dirname "$0")"; npm ci --silent; npx esbuild main.js --bundle --minify --target=es2020 --legal-comments=eof --outfile=../www/g2.js
