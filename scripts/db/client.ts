import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

config({ path: [".env.local", ".env"] });

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) throw new Error("MIGRATION_DATABASE_URL is required for db scripts");
// NEVER fall back to DATABASE_URL — transaction-pooler URLs are unsuitable
// for migration tooling and are not configured for this project.

const client = postgres(url, { prepare: false });
export const db = drizzle(client);
