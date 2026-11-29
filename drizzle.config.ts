import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// All secrets live in .env.local (Next.js reads it; `neon link` writes the DB vars there).
config({ path: [".env.local", ".env"], quiet: true });

export default defineConfig({
  schema: "./src/db/schema",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    // Migrations run DDL, so prefer the direct (unpooled) connection when available.
    url: (process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL)!,
  },
  strict: true,
  verbose: true,
});
