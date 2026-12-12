"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { localePath } from "@/i18n/config";
import { getRequestLocale } from "@/i18n/server";

import { auth } from "./index";

export async function signOut() {
  await auth.api.signOut({ headers: await headers() });
  redirect(localePath(await getRequestLocale(), "/"));
}
