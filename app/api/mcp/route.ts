import { randomUUID } from "node:crypto";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { authorizeMcpRequest, McpAuthError, loadMcpTenantContext } from "@/lib/mcp-auth";
import { createSubscriptionMcpServer } from "@/lib/mcp-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type McpSession = {
  server: ReturnType<typeof createSubscriptionMcpServer>;
  transport: WebStandardStreamableHTTPServerTransport;
};

const sessions = new Map<string, McpSession>();

function createJsonRpcError(status: number, message: string) {
  return Response.json(
    {
      jsonrpc: "2.0",
      error: {
        code: status === 401 ? -32001 : -32000,
        message,
      },
      id: null,
    },
    {
      status,
      headers: {
        Allow: "GET, POST, DELETE, OPTIONS",
      },
    },
  );
}

async function createSession() {
  const server = createSubscriptionMcpServer(loadMcpTenantContext);
  let sessionId: string | null = null;
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: () => randomUUID(),
    onsessioninitialized(initializedSessionId) {
      sessionId = initializedSessionId;
      sessions.set(initializedSessionId, { server, transport });
    },
    onsessionclosed(initializedSessionId) {
      const session = sessions.get(initializedSessionId);

      if (session?.transport === transport) {
        sessions.delete(initializedSessionId);
      }

      return server.close();
    },
  });

  transport.onclose = () => {
    if (sessionId) {
      sessions.delete(sessionId);
    }

    void server.close();
  };

  await server.connect(transport);
  return { server, transport };
}

function getSession(request: Request) {
  const sessionId = request.headers.get("mcp-session-id");

  if (!sessionId) {
    return null;
  }

  const session = sessions.get(sessionId);

  if (!session) {
    throw new Error("Unknown MCP session. Start with an initialize request.");
  }

  return session;
}

async function authorize(request: Request) {
  try {
    await authorizeMcpRequest(request);
  } catch (error) {
    if (error instanceof McpAuthError) {
      return createJsonRpcError(error.status, error.message);
    }

    throw error;
  }

  return null;
}

export async function POST(request: Request) {
  const authFailure = await authorize(request);

  if (authFailure) {
    return authFailure;
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return createJsonRpcError(400, "Request body must be valid JSON.");
  }

  try {
    const existingSession = getSession(request);
    const session =
      existingSession ??
      (isInitializeRequest(body)
        ? await createSession()
        : null);

    if (!session) {
      return createJsonRpcError(400, "Missing MCP session. Start with initialize.");
    }

    return await session.transport.handleRequest(request, {
      parsedBody: body,
    });
  } catch (error) {
    return createJsonRpcError(
      error instanceof Error ? 404 : 500,
      error instanceof Error ? error.message : "Failed to handle MCP request.",
    );
  }
}

export async function GET(request: Request) {
  const authFailure = await authorize(request);

  if (authFailure) {
    return authFailure;
  }

  try {
    const session = getSession(request);

    if (!session) {
      return createJsonRpcError(400, "Missing mcp-session-id header.");
    }

    return await session.transport.handleRequest(request);
  } catch (error) {
    return createJsonRpcError(
      error instanceof Error ? 404 : 500,
      error instanceof Error ? error.message : "Failed to open MCP SSE stream.",
    );
  }
}

export async function DELETE(request: Request) {
  const authFailure = await authorize(request);

  if (authFailure) {
    return authFailure;
  }

  try {
    const session = getSession(request);

    if (!session) {
      return createJsonRpcError(400, "Missing mcp-session-id header.");
    }

    return await session.transport.handleRequest(request);
  } catch (error) {
    return createJsonRpcError(
      error instanceof Error ? 404 : 500,
      error instanceof Error ? error.message : "Failed to close MCP session.",
    );
  }
}

export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      Allow: "GET, POST, DELETE, OPTIONS",
    },
  });
}
