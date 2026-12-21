// Vercel serverless entry for the SmartTech Assist demo deployment.
// The build (scripts/build-vercel.sh) compiles the backend and creates a
// seeded demo SQLite template at backend/prisma/demo.db. Each cold start
// copies it to /tmp (the only writable place), so demo data is EPHEMERAL:
// it resets whenever the function instance is recycled. No real secrets
// here: GEMINI_API_KEY only works if set in the hosting environment.
const fs = require("fs");
const path = require("path");

const tmpDb = "/tmp/smarttech-demo.db";
if (!fs.existsSync(tmpDb)) {
  const template = path.join(__dirname, "..", "backend", "prisma", "demo.db");
  fs.copyFileSync(template, tmpDb);
}
process.env.DATABASE_URL = process.env.DATABASE_URL || `file:${tmpDb}`;
process.env.SMARTTECH_DEMO = process.env.SMARTTECH_DEMO || "1";
// Demo-only signing secret so tokens survive across instances of the public
// demo (demo accounts are public anyway). Set JWT_SECRET in hosting for
// anything beyond the demo.
process.env.JWT_SECRET = process.env.JWT_SECRET || "smarttech-public-demo-only-secret";
process.env.UPLOAD_DIR = process.env.UPLOAD_DIR || "/tmp/smarttech-uploads";

const { app } = require("../backend/dist/src/app.js");
module.exports = app;
