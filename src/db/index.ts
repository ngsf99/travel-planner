import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";

import * as schema from "./schema";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set");
}

// Neon HTTP driver: no interactive transactions. Use db.batch([...]) when several
// writes must succeed or fail together (it runs them in one transaction).
export const db = drizzle({ client: neon(databaseUrl), schema });
