import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";

import { db } from "@/db";
import * as schema from "@/db/schema";

// No "server-only" import here: the Better Auth CLI loads this file outside Next.

function allowedEmails(): string[] {
  return (process.env.ALLOWED_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

/** Personal app: only listed Google accounts may create a user. Empty list = dev only. */
function mayCreateUser(email: string): boolean {
  const list = allowedEmails();
  if (list.length === 0) return process.env.NODE_ENV !== "production";
  return list.includes(email.toLowerCase());
}

export const auth = betterAuth({
  appName: "Travel Planner",
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "pg", schema }),
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      // Sign-in only asks for basic profile scopes. Calendar scopes will be requested
      // separately (incremental auth) when Calendar sync is added.
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // slide the expiry at most once a day
    cookieCache: { enabled: true, maxAge: 60 * 5 },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (newUser) => {
          if (!mayCreateUser(newUser.email)) {
            throw new APIError("FORBIDDEN", { message: "This travel planner is private." });
          }
        },
      },
    },
  },
  // nextCookies must stay last so Server Actions can set auth cookies.
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
