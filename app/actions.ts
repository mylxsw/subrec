"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ActionState, idleActionState } from "@/lib/action-state";
import {
  createSubscription,
  deleteSubscription,
  updateSubscription,
} from "@/lib/subscriptions";
import {
  BillingCycle,
  SubscriptionInput,
  SubscriptionStatus,
} from "@/lib/subscription-types";
import { createClient } from "@/lib/supabase/server";

function readField(formData: FormData, key: string) {
  return formData.get(key)?.toString().trim() ?? "";
}

function parseSubscriptionInput(formData: FormData): SubscriptionInput {
  const amount = Number(readField(formData, "amount"));
  const balanceValue = readField(formData, "balance");
  const billingCycle = readField(formData, "billingCycle") as BillingCycle;

  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error("Amount must be a valid number zero or greater.");
  }

  const balance =
    balanceValue === ""
      ? null
      : Number.isFinite(Number(balanceValue))
        ? Number(balanceValue)
        : Number.NaN;

  if (balance !== null && (!Number.isFinite(balance) || balance < 0)) {
    throw new Error("Balance must be a valid number zero or greater.");
  }

  const input: SubscriptionInput = {
    name: readField(formData, "name"),
    vendor: readField(formData, "vendor"),
    category: readField(formData, "category"),
    plan: readField(formData, "plan"),
    amount,
    balance,
    currency: readField(formData, "currency") || "USD",
    billingCycle,
    renewalDate:
      billingCycle === "one_time" ? null : readField(formData, "renewalDate"),
    startDate: readField(formData, "startDate"),
    status: readField(formData, "status") as SubscriptionStatus,
    paymentMethod: readField(formData, "paymentMethod"),
    notes: readField(formData, "notes"),
  };

  const requiredFields: Array<keyof SubscriptionInput> = [
    "name",
    "vendor",
    "category",
    "plan",
    "currency",
    "billingCycle",
    "startDate",
    "status",
    "paymentMethod",
  ];

  for (const field of requiredFields) {
    if (!input[field]) {
      throw new Error(`Missing required field: ${field}`);
    }
  }

  if (input.billingCycle !== "one_time" && !input.renewalDate) {
    throw new Error("Missing required field: renewalDate");
  }

  return input;
}

export async function createSubscriptionAction(formData: FormData) {
  try {
    await createSubscription(parseSubscriptionInput(formData));
    revalidatePath("/");
    return {
      status: "success",
      message: "Subscription created.",
    } satisfies ActionState;
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error ? error.message : "Failed to create subscription.",
    } satisfies ActionState;
  }
}

export async function upsertSubscriptionAction(
  previousState: ActionState = idleActionState,
  formData: FormData,
) {
  void previousState;
  const id = readField(formData, "id");

  try {
    if (!id) {
      return await createSubscriptionAction(formData);
    }

    await updateSubscription(id, parseSubscriptionInput(formData));
    revalidatePath("/");

    return {
      status: "success",
      message: "Subscription updated.",
    } satisfies ActionState;
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error ? error.message : "Failed to save subscription.",
    } satisfies ActionState;
  }
}

export async function deleteSubscriptionAction(
  previousState: ActionState = idleActionState,
  formData: FormData,
) {
  void previousState;
  const id = readField(formData, "id");

  if (!id) {
    return {
      status: "error",
      message: "Missing subscription id.",
    } satisfies ActionState;
  }

  try {
    await deleteSubscription(id);
    revalidatePath("/");

    return {
      status: "success",
      message: "Subscription deleted.",
    } satisfies ActionState;
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error ? error.message : "Failed to delete subscription.",
    } satisfies ActionState;
  }
}

export async function signOutAction() {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();

  if (error) {
    throw new Error(`Failed to sign out: ${error.message}`);
  }

  redirect("/login");
}
