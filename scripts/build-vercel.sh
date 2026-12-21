#!/usr/bin/env bash
# Build for the public web demo (Vercel): seeded ephemeral SQLite backend as a
# serverless function + Expo web export (PWA) as static output.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== Backend: install, prisma (SQLite), seed demo template, compile =="
cd backend
npm install --no-audit --no-fund
export DATABASE_URL="file:./demo.db"
npx prisma generate --schema prisma/schema.dev.prisma || test -f node_modules/.prisma/client/index.js
rm -f prisma/demo.db
npx prisma db push --schema prisma/schema.dev.prisma --skip-generate
npx tsx prisma/seed.ts
npx tsc
cd ..

echo "== Mobile: install + Expo web export (same-origin API) =="
cd mobile
npm install --no-audit --no-fund
EXPO_PUBLIC_API_URL="" npx expo export --platform web
cd ..

echo "Build done: mobile/dist (static) + api/index.js (function)"
