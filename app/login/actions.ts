"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function readCredential(formData: FormData, key: string) {
  return formData.get(key)?.toString().trim() ?? "";
}

function toMessagePath(message: string) {
  return `/login?message=${encodeURIComponent(message)}`;
}

function readSafeNextPath(formData: FormData) {
  const value = formData.get("next")?.toString().trim() ?? "";
  return value.startsWith("/") ? value : "/";
}

export async function login(formData: FormData) {
  const email = readCredential(formData, "email");
  const password = readCredential(formData, "password");
  const next = readSafeNextPath(formData);

  if (!email || !password) {
    redirect(`${toMessagePath("Email and password are required.")}&next=${encodeURIComponent(next)}`);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    redirect(`${toMessagePath(error.message)}&next=${encodeURIComponent(next)}`);
  }

  redirect(next);
}

export async function signup(formData: FormData) {
  const email = readCredential(formData, "email");
  const password = readCredential(formData, "password");
  const next = readSafeNextPath(formData);

  if (!email || !password) {
    redirect(`${toMessagePath("Email and password are required.")}&next=${encodeURIComponent(next)}`);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        workspace_name: `${email.split("@")[0]} workspace`,
      },
    },
  });

  if (error) {
    redirect(`${toMessagePath(error.message)}&next=${encodeURIComponent(next)}`);
  }

  if (data.session) {
    redirect(next);
  }

  redirect(
    `${toMessagePath(
      "Account created. If email confirmation is enabled, confirm the email before signing in.",
    )}&next=${encodeURIComponent(next)}`,
  );
}
