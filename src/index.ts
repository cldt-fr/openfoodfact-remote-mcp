import express, { type NextFunction, type Request, type Response } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { OpenFoodFactsClient } from "./openfoodfacts.js";
import { buildMcpServer } from "./mcp.js";

const PORT = Number(process.env.PORT ?? 3000);
const AUTH_TOKEN = process.env.AUTH_TOKEN?.trim() || null;
const OFF_USER_AGENT =
  process.env.OFF_USER_AGENT?.trim() ||
  "openfoodfacts-remote-mcp/0.1 (+https://github.com/)";
const OFF_COUNTRY = process.env.OFF_COUNTRY?.trim() || "world";
const OFF_LANGUAGE = process.env.OFF_LANGUAGE?.trim() || "fr";

const off = new OpenFoodFactsClient({
  userAgent: OFF_USER_AGENT,
  country: OFF_COUNTRY,
  language: OFF_LANGUAGE,
});

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.json({ ok: true, name: "openfoodfacts-remote-mcp", version: "0.1.0" });
});

function authMiddleware(req: Request, res: Response, next: NextFunction) {
  if (!AUTH_TOKEN) return next();
  const header = req.header("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match || match[1].trim() !== AUTH_TOKEN) {
    res.status(401).json({
      jsonrpc: "2.0",
      error: { code: -32001, message: "Unauthorized" },
      id: null,
    });
    return;
  }
  next();
}

async function handleMcp(req: Request, res: Response) {
  // Stateless mode: spin up a transport + server per request.
  // Simpler to operate and matches how claude.ai web connects.
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  const server = buildMcpServer(off);

  res.on("close", () => {
    transport.close().catch(() => {});
    server.close().catch(() => {});
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("MCP request failed:", err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal server error" },
        id: null,
      });
    }
  }
}

app.post("/mcp", authMiddleware, handleMcp);

// Streamable HTTP also allows GET (server-initiated SSE) and DELETE (session
// termination). In stateless mode we have no sessions, so reject these
// gracefully rather than 404.
app.get("/mcp", authMiddleware, (_req, res) => {
  res.status(405).json({
    jsonrpc: "2.0",
    error: { code: -32000, message: "Method not allowed (stateless server)" },
    id: null,
  });
});
app.delete("/mcp", authMiddleware, (_req, res) => {
  res.status(405).json({
    jsonrpc: "2.0",
    error: { code: -32000, message: "Method not allowed (stateless server)" },
    id: null,
  });
});

app.listen(PORT, () => {
  console.log(
    `openfoodfacts-remote-mcp listening on :${PORT} ` +
      `(auth=${AUTH_TOKEN ? "bearer" : "none"}, country=${OFF_COUNTRY}, lang=${OFF_LANGUAGE})`,
  );
});
