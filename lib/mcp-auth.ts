import "server-only";

import { timingSafeEqual } from "node:crypto";
import { getMcpEnv } from "@/lib/env";
import type { SubscriptionAccessContext } from "@/lib/subscriptions";
import { createAdminClient } from "@/lib/supabase/admin";

class McpAuthError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "McpAuthError";
  }
}

function parseBearerToken(header: string | null) {
  if (!header) {
    throw new McpAuthError("Missing Authorization header.", 401);
  }

  const [scheme, token] = header.split(" ");

  if (scheme !== "Bearer" || !token) {
    throw new McpAuthError("Expected Authorization: Bearer <token>.", 401);
  }

  return token;
}

function secureCompare(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}

export async function loadMcpTenantContext(): Promise<SubscriptionAccessContext> {
  const { tenantId } = getMcpEnv();
  const supabase = createAdminClient();
  const { data: tenant, error } = await supabase
    .from("tenants")
    .select("id, name, slug")
    .eq("id", tenantId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load MCP tenant: ${error.message}`);
  }

  if (!tenant) {
    throw new Error(`Configured MCP tenant ${tenantId} was not found.`);
  }

  return {
    supabase,
    tenant,
    user: {
      id: `mcp:${tenant.id}`,
      email: "mcp-api@subrec.local",
    },
    createdByUserId: null,
  };
}

export async function authorizeMcpRequest(request: Request) {
  const { apiKey } = getMcpEnv();
  const token = parseBearerToken(request.headers.get("authorization"));

  if (!secureCompare(token, apiKey)) {
    throw new McpAuthError("Invalid MCP API key.", 401);
  }
}

export { McpAuthError };
