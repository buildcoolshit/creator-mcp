# Connect Creator MCP to Claude Desktop

> The full setup guide for every client (Claude Desktop, Claude Code, Codex, Cursor, Claude Duet, claude.ai, ChatGPT) is [SETUP.md](SETUP.md). This page is the detailed Claude Desktop reference.

Takes about two minutes. Works with no API keys (mock mode).

## 1. Install and build

```bash
cd creator-mcp
npm install
npm run build
```

`npm run build` compiles TypeScript to `dist/`. Claude Desktop runs the compiled file `dist/src/index.js`, so rebuild after any code change.

Quick check that the build exists:

```bash
ls dist/src/index.js
```

## 2. Find the absolute path

Claude Desktop does not run from your repo folder, so relative paths won't work.

```bash
pwd
# e.g. /Users/you/code/creator-mcp
```

Your server path is that output plus `/dist/src/index.js`, e.g. `/Users/you/code/creator-mcp/dist/src/index.js`.

On Windows (PowerShell), use `(Get-Location).Path`, and write the path with escaped backslashes in JSON (`C:\\Users\\you\\creator-mcp\\dist\\src\\index.js`) or forward slashes.

## 3. Edit the Claude Desktop config

Open (create it if it doesn't exist):

| OS | Config file |
|---|---|
| macOS | `~/Library/Application Support/Claude/claude_desktop_config.json` |
| Windows | `%APPDATA%\Claude\claude_desktop_config.json` |

You can also get there from Claude Desktop: **Settings → Developer → Edit Config**.

Add `creator-mcp` under `mcpServers`. If the file already has other servers, add it next to them; don't replace the whole file.

```json
{
  "mcpServers": {
    "creator-mcp": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/creator-mcp/dist/src/index.js"],
      "env": {
        "CREATOR_MCP_MOCK": "1"
      }
    }
  }
}
```

A copy of this snippet lives in `examples/claude_desktop_config.json`.

### Using real data

Switch mock off and pass only the credentials you have. Claude Desktop does not read your `.env` file, so put the variables in `env`:

```json
"env": {
  "CREATOR_MCP_MOCK": "0",
  "YOUTUBE_API_KEY": "…",
  "YOUTUBE_CHANNEL_ID": "UC…",
  "GITHUB_TOKEN": "…",
  "GITHUB_USERNAME": "…"
}
```

This file holds secrets in plain text on your machine: don't share it or commit a copy. Connectors without credentials return a clear `MISSING_CREDENTIAL` error; they don't fake data.

## 4. Restart Claude Desktop

Fully quit (macOS: **Cmd+Q**, Windows: quit from the system tray), then reopen. Closing the window is not enough.

## 5. Verify

- Open the tools / connectors menu in the message box. You should see **creator-mcp** with five tools: `get_post_analytics`, `best_time_to_post`, `summarize_comments`, `track_deadlines`, `draft_caption`.
- Ask Claude: **"What tools does creator-mcp have?"**
- Then try: **"Use creator-mcp: why did my last reel flop, and when should I post the next one?"**

In mock mode, answers should mention that the data is sample data (every result carries `mock: true` and a note).

## Troubleshooting

**The server doesn't appear / shows as failed**

- Check the logs:
  - macOS: `~/Library/Logs/Claude/mcp*.log` (e.g. `tail -n 50 ~/Library/Logs/Claude/mcp-server-creator-mcp.log`)
  - Windows: `%APPDATA%\Claude\logs\mcp*.log`
- Make sure the JSON is valid (no trailing commas). `node -e "JSON.parse(require('fs').readFileSync(process.argv[1]))" "<path to config>"` will tell you.
- Confirm `dist/src/index.js` exists at the exact path in `args` (run `npm run build` again).

**`node` not found, or the wrong Node version**

Claude Desktop doesn't load your shell profile, so `nvm`/`fnm`/Homebrew paths may be missing. Use the full path:

```bash
which node      # e.g. /Users/you/.nvm/versions/node/v22.11.0/bin/node
node --version  # must be v22.12 or newer
```

Put that full path in `"command"` instead of `"node"`.

**Server starts, then disconnects with JSON/parse errors**

In stdio mode, stdout is the protocol channel. Anything printed to stdout (a stray `console.log`) corrupts it. Creator MCP logs to stderr only; if you've added code, use the logger in `src/lib/logger.ts`, not `console.log`.

**Run the server by hand**

```bash
node dist/src/index.js
```

It should start and wait silently for input on stdin (any log lines go to stderr). Press Ctrl+C to stop. For more detail set `CREATOR_MCP_LOG_LEVEL=debug`.

You can also inspect it with the official MCP Inspector:

```bash
npx @modelcontextprotocol/inspector node dist/src/index.js
```
