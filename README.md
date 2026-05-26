# openfoodfacts-remote-mcp

> A **Remote MCP server** that exposes the [Open Food Facts](https://world.openfoodfacts.org/data) database to Claude, Claude.ai, Cursor, and any other [Model Context Protocol](https://modelcontextprotocol.io) client.

<p align="center">
  <a href="https://nodejs.org"><img alt="Node" src="https://img.shields.io/badge/node-%3E%3D20-43853d"></a>
  <a href="https://www.typescriptlang.org/"><img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.x-3178c6"></a>
  <a href="https://modelcontextprotocol.io"><img alt="MCP" src="https://img.shields.io/badge/MCP-2025--03--26-6f4cff"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue"></a>
  <a href="https://www.docker.com/"><img alt="Docker" src="https://img.shields.io/badge/docker-ready-2496ed"></a>
</p>

Search foods, look up products by barcode, and surface nutrition scores (Nutri-Score, NOVA, Eco-Score) directly from your LLM, with zero data hosting on your side — the server queries the public Open Food Facts APIs in real time.

---

## Features

- 🔎 **Full-text search** with rich filters (category, brand, country, label, Nutri-Score grade, NOVA group, sort).
- 📦 **Barcode lookup** (EAN-8 / EAN-13 / UPC) returning the full product fiche.
- 🍎 **Compact nutrition summary** when the model only needs macros + scores.
- 🆚 **Side-by-side comparison** of up to 6 products.
- 🚀 **Streamable HTTP transport** (MCP `2025-03-26` spec) — stateless, single `/mcp` endpoint.
- 🔐 Optional **bearer-token auth** (env-driven). Public mode is compatible with Claude.ai web connectors.
- 🐳 **Production-ready Docker image** (multi-stage Alpine, non-root, healthcheck).

## Available tools

| Tool | Description |
| --- | --- |
| `search_products` | Free-text search with optional filters (`categories`, `brands`, `countries`, `labels`, `nutriscore_grade`, `nova_group`, `sort_by`). Paginated. |
| `get_product_by_barcode` | Returns the full product fiche (ingredients, allergens, scores, nutriments, image, ...) for an EAN/UPC. |
| `get_nutrition` | Compact snapshot (Nutri-Score, NOVA, Eco-Score, macros per 100 g) for a barcode. Ideal when the model just needs the numbers. |
| `compare_products` | Compares 2 to 6 products side by side on scores and macros. |

## Quick start

### Run with Docker (recommended)

```bash
git clone https://github.com/<you>/openfoodfacts-remote-mcp.git
cd openfoodfacts-remote-mcp
cp .env.example .env
docker compose up -d --build
```

The server listens on `http://localhost:3000` by default. The MCP endpoint is `POST /mcp`, and a health check is exposed on `GET /health`.

### Run from source

Requirements: Node.js ≥ 20.

```bash
cp .env.example .env
npm install
npm run dev      # tsx watch mode
# or
npm run build && npm start
```

## Configuration

All settings are environment variables. See [`.env.example`](./.env.example).

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port the server listens on. |
| `HOST_PORT` | `3000` | Host-side port published by `docker-compose`. |
| `AUTH_TOKEN` | *(unset)* | If set, every request to `/mcp` must include `Authorization: Bearer <token>`. Leave unset for a public server. |
| `OFF_USER_AGENT` | `openfoodfacts-remote-mcp/0.1 ...` | User-Agent sent to Open Food Facts. **Please customize this** — OFF rate-limits anonymous/generic UAs. |
| `OFF_COUNTRY` | `world` | OFF subdomain used for barcode lookups (`world`, `fr`, `us`, `de`, ...). |
| `OFF_LANGUAGE` | `fr` | Language hint passed to Search-a-licious (`langs` parameter). |

## Connecting a client

### Claude.ai (web) — Custom Connector

1. Deploy the server behind a **public HTTPS** URL (Fly.io, Railway, Cloudflare Tunnel, nginx + Let's Encrypt, ...). Claude.ai rejects `localhost` and plaintext HTTP.
2. In Claude.ai → **Settings → Connectors → Add custom connector**.
3. Enter `https://your-domain.tld/mcp`.
4. **Auth choice**:
   - Leave `AUTH_TOKEN` **empty** for a public connector — simplest path.
   - The Claude.ai connector UI only exposes OAuth; a static bearer token will not work directly. To gate access, either front the server with an OAuth proxy or keep it internal and use Claude Desktop / Claude Code instead.

### Claude Desktop / Claude Code

Add to your `~/.claude.json` (or run `claude mcp add`):

```jsonc
{
  "mcpServers": {
    "openfoodfacts": {
      "type": "http",
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_OPTIONAL_TOKEN"
      }
    }
  }
}
```

Omit `headers` when `AUTH_TOKEN` is not configured server-side.

### Cursor / other MCP-aware editors

Most clients accept a `streamable-http` (or `http`) transport pointing at `/mcp`. Refer to your client's docs and pass the bearer token via headers if you set one.

## Claude Code skill (optional)

A companion **Claude Code skill** ships in [`skill/openfoodfacts/`](./skill/openfoodfacts/). It teaches Claude when to pick which tool, how to read the Open Food Facts taxonomy filters (`en:organic`, `nutriscore_grade: a`, …), and how to format scores for the user.

Install it with one command:

```bash
# Install for your user (recommended) — no clone needed
curl -fsSL https://raw.githubusercontent.com/cldt-fr/openfoodfact-remote-mcp/main/skill/install.sh | bash

# Or, from a local clone
./skill/install.sh

# Or, scope it to the current project only
SCOPE=project ./skill/install.sh
```

The script copies `SKILL.md` to `~/.claude/skills/openfoodfacts/` (user scope) or `./.claude/skills/openfoodfacts/` (project scope). Restart Claude Code to pick it up.

The skill *uses* the MCP tools — make sure the server is connected first:

```bash
claude mcp add openfoodfacts http://localhost:3000/mcp --transport http
```

## Smoke-testing the server

Initialize the session:

```bash
curl -X POST http://localhost:3000/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl","version":"1"}}}'
```

Call a tool (Nutella):

```bash
curl -X POST http://localhost:3000/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_nutrition","arguments":{"barcode":"3017620422003"}}}'
```

## Example prompts

- *"Find me plain Greek yogurts with a Nutri-Score of A."*
- *"What's the Nutri-Score of barcode `3017620422003`?"*
- *"Compare the nutrition of `3017620422003`, `3017620425035`, and `8000500310427`."*
- *"Find organic dark chocolates (`en:organic` label) with NOVA 1 or 2."*

## Architecture

```
client (Claude / Cursor / ...)
        │  Streamable HTTP (JSON-RPC 2.0)
        ▼
┌─────────────────────────────────────────┐
│  Express + @modelcontextprotocol/sdk    │
│  ────────────────────────────────────   │
│  • POST /mcp   (MCP endpoint, stateless)│
│  • GET  /health                         │
│  • Optional bearer-token middleware     │
└─────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────┐
│  Open Food Facts client                 │
│  • search.openfoodfacts.org  (Search-a-licious)
│  • {country}.openfoodfacts.org/api/v2   │
└─────────────────────────────────────────┘
```

```
.
├── Dockerfile
├── docker-compose.yml
├── package.json
├── tsconfig.json
├── .env.example
└── src/
    ├── index.ts          # HTTP server + Streamable HTTP transport
    ├── mcp.ts            # MCP tool declarations
    └── openfoodfacts.ts  # Open Food Facts API client
```

The MCP server runs in **stateless mode**: a fresh `StreamableHTTPServerTransport` is instantiated per request. This keeps the operational surface minimal and matches how most remote MCP clients (including Claude.ai web) connect.

## Development

```bash
npm install
npm run dev         # tsx watch mode with hot reload
npm run typecheck   # tsc --noEmit
npm run build       # emit dist/
npm start           # run the compiled server
```

## Contributing

Contributions are very welcome! A few ideas if you're looking for somewhere to start:

- 🛒 New tools: nearby alternatives, healthier-pick suggestion, recipe-from-pantry, etc.
- 🌍 Better i18n / per-locale defaults.
- 🧪 Tests against recorded OFF fixtures.
- 🔐 An OAuth 2.1 adapter so the server can be added to Claude.ai with proper auth.
- 📊 Observability (structured logs, OpenTelemetry).

Please:

1. Open an issue first for substantial changes so we can align on direction.
2. Run `npm run typecheck` before pushing.
3. Keep PRs focused — one feature/fix per PR.

## Acknowledgements

- [Open Food Facts](https://world.openfoodfacts.org/) — the collaborative, open food database (ODbL license) this server queries. The project does **not** ship any OFF data; it calls the public APIs at request time. **Please set a descriptive `OFF_USER_AGENT`** to help the OFF maintainers identify traffic.
- [Model Context Protocol](https://modelcontextprotocol.io/) and the [TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk).

## Disclaimer

This is an **unofficial** project and is not affiliated with or endorsed by Open Food Facts or Anthropic. Data quality depends entirely on the Open Food Facts contributor community — use it accordingly (especially for nutrition and allergens).

## License

[MIT](./LICENSE)
