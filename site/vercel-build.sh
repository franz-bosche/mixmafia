#!/usr/bin/env bash
# Build del sito su Vercel: pagine statiche + web player (app con licenza attiva).
set -euo pipefail
API="${MM_API:-https://tvqrqhqhebqvltjiulwx.supabase.co/functions/v1/api}"
SITE="${MM_SITE:-https://mixmafia.vercel.app}"
rm -rf out && mkdir -p out/player
cp -r site/public/. out/
node app/build.js --api="$API" --site="$SITE"
cp app/dist/index.html out/player/index.html
echo "Sito pronto in out/ (player incluso)"
