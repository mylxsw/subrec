import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

type MembershipRecord = {
  id: string;
  role: string;
  tenant_id: string;
};

export type TenantContext = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: {
    id: string;
    email: string;
  };
  membership: {
    id: string;
    role: string;
  };
  tenant: {
    id: string;
    name: string;
    slug: string | null;
  };
};

export async function requireTenantContext(): Promise<TenantContext> {
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/login");
  }

  const { data, error } = await supabase
    .from("tenant_memberships")
    .select("id, role, tenant_id")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(`Failed to load tenant membership: ${error.message}`);
  }

  const memberships = (data ?? []) as MembershipRecord[];
  const membership = memberships[0] ?? null;

  if (!membership) {
    throw new Error("No tenant membership found for the signed-in user.");
  }

  const { data: tenant, error: tenantError } = await supabase
    .from("tenants")
    .select("id, name, slug")
    .eq("id", membership.tenant_id)
    .maybeSingle();

  if (tenantError) {
    throw new Error(`Failed to load tenant: ${tenantError.message}`);
  }

  if (!tenant) {
    throw new Error("The tenant membership exists, but the linked tenant record was not found.");
  }

  return {
    supabase,
    user: {
      id: user.id,
      email: user.email ?? "",
    },
    membership: {
      id: membership.id,
      role: membership.role,
    },
    tenant,
  };
}
