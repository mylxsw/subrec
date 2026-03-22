import "server-only";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod/v4";
import {
  createSubscriptionForContext,
  deleteSubscriptionForContext,
  getDashboardDataForContext,
  getSubscriptionForContext,
  listSubscriptionsForContext,
  type SubscriptionAccessContext,
  updateSubscriptionForContext,
} from "@/lib/subscriptions";

type ContextLoader = () => Promise<SubscriptionAccessContext>;

const billingCycleSchema = z.enum(["monthly", "yearly", "quarterly", "weekly", "one_time"]);
const subscriptionStatusSchema = z.enum(["active", "trial", "paused", "cancelled"]);
const subscriptionShape = {
  id: z.string(),
  name: z.string(),
  vendor: z.string(),
  category: z.string(),
  plan: z.string(),
  amount: z.number(),
  balance: z.number().nullable(),
  currency: z.string(),
  billingCycle: billingCycleSchema,
  renewalDate: z.string().nullable(),
  startDate: z.string(),
  status: subscriptionStatusSchema,
  paymentMethod: z.string(),
  notes: z.string(),
  monthlySpend: z.number(),
  monthlySpendUsd: z.number(),
  annualSpend: z.number(),
};
const categoryBreakdownShape = {
  category: z.string(),
  monthlySpend: z.number(),
  annualSpend: z.number(),
};
const subscriptionInputShape = {
  name: z.string().min(1),
  vendor: z.string().min(1),
  category: z.string().min(1),
  plan: z.string().min(1),
  amount: z.number().nonnegative(),
  balance: z.number().nonnegative().nullable(),
  currency: z.string().min(1),
  billingCycle: billingCycleSchema,
  renewalDate: z.string().nullable(),
  startDate: z.string().min(1),
  status: subscriptionStatusSchema,
  paymentMethod: z.string().min(1),
  notes: z.string(),
};
const dashboardOutputShape = {
  tenant: z.object({
    id: z.string(),
    name: z.string(),
  }),
  user: z.object({
    id: z.string(),
    email: z.string(),
  }),
  subscriptions: z.array(z.object(subscriptionShape)),
  summary: z.object({
    activeCount: z.number().int(),
    trialCount: z.number().int(),
    pausedCount: z.number().int(),
    monthlySpend: z.number().nullable(),
    annualSpend: z.number().nullable(),
    oneTimeSpend: z.number().nullable(),
    summaryCurrency: z.string().nullable(),
    isEstimated: z.boolean(),
    renewingSoonCount: z.number().int(),
  }),
  upcomingRenewals: z.array(z.object(subscriptionShape)),
  categoryBreakdown: z.array(z.object(categoryBreakdownShape)),
};

function formatStructuredContent(content: unknown) {
  return JSON.stringify(content, null, 2);
}

export function createSubscriptionMcpServer(loadContext: ContextLoader) {
  const server = new McpServer({
    name: "subrec-mcp",
    version: "0.1.0",
  });

  server.registerTool(
    "list_subscriptions",
    {
      title: "List Subscriptions",
      description: "List all subscriptions for the authenticated tenant.",
      inputSchema: {},
      outputSchema: {
        tenantId: z.string(),
        count: z.number().int(),
        subscriptions: z.array(z.object(subscriptionShape)),
      },
    },
    async () => {
      const context = await loadContext();
      const subscriptions = await listSubscriptionsForContext(context);
      const structuredContent = {
        tenantId: context.tenant.id,
        count: subscriptions.length,
        subscriptions,
      };

      return {
        content: [{ type: "text", text: formatStructuredContent(structuredContent) }],
        structuredContent,
      };
    },
  );

  server.registerTool(
    "get_subscription",
    {
      title: "Get Subscription",
      description: "Fetch one subscription by id for the authenticated tenant.",
      inputSchema: {
        id: z.string().uuid(),
      },
      outputSchema: {
        subscription: z.object(subscriptionShape),
      },
    },
    async ({ id }) => {
      const subscription = await getSubscriptionForContext(await loadContext(), id);

      if (!subscription) {
        throw new Error(`Subscription ${id} was not found.`);
      }

      const structuredContent = { subscription };
      return {
        content: [{ type: "text", text: formatStructuredContent(structuredContent) }],
        structuredContent,
      };
    },
  );

  server.registerTool(
    "create_subscription",
    {
      title: "Create Subscription",
      description: "Create a new subscription for the authenticated tenant.",
      inputSchema: subscriptionInputShape,
      outputSchema: {
        subscription: z.object(subscriptionShape),
      },
    },
    async (input) => {
      const subscription = await createSubscriptionForContext(await loadContext(), input);
      const structuredContent = { subscription };

      return {
        content: [{ type: "text", text: formatStructuredContent(structuredContent) }],
        structuredContent,
      };
    },
  );

  server.registerTool(
    "update_subscription",
    {
      title: "Update Subscription",
      description: "Update an existing subscription for the authenticated tenant.",
      inputSchema: {
        id: z.string().uuid(),
        ...subscriptionInputShape,
      },
      outputSchema: {
        subscription: z.object(subscriptionShape),
      },
    },
    async ({ id, ...input }) => {
      const subscription = await updateSubscriptionForContext(await loadContext(), id, input);
      const structuredContent = { subscription };

      return {
        content: [{ type: "text", text: formatStructuredContent(structuredContent) }],
        structuredContent,
      };
    },
  );

  server.registerTool(
    "delete_subscription",
    {
      title: "Delete Subscription",
      description: "Delete a subscription for the authenticated tenant.",
      inputSchema: {
        id: z.string().uuid(),
      },
      outputSchema: {
        subscription: z.object(subscriptionShape),
      },
    },
    async ({ id }) => {
      const subscription = await deleteSubscriptionForContext(await loadContext(), id);
      const structuredContent = { subscription };

      return {
        content: [{ type: "text", text: formatStructuredContent(structuredContent) }],
        structuredContent,
      };
    },
  );

  server.registerTool(
    "get_dashboard",
    {
      title: "Get Dashboard",
      description: "Return the tenant dashboard summary and subscription breakdowns.",
      inputSchema: {},
      outputSchema: dashboardOutputShape,
    },
    async () => {
      const structuredContent = await getDashboardDataForContext(await loadContext());

      return {
        content: [{ type: "text", text: formatStructuredContent(structuredContent) }],
        structuredContent,
      };
    },
  );

  return server;
}
