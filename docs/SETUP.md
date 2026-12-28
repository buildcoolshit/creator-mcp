# Setup guide

Start with the demo on sample data, then connect one AI, then switch on real data one connector at a time.

- **On this computer** (Claude Desktop, Claude Code, Codex, Cursor): your AI app starts Creator MCP itself. Nothing is opened to the network.
- **Anywhere else** (a dot, Claude Duet, Claude on claude.ai, ChatGPT): access goes through **[Tailscale](https://tailscale.com)**, and only Tailscale. Creator MCP only ever listens on `127.0.0.1`, never on a public port, and every remote request has to carry your access token.

Contents:
[1. Install](#1-install) ·
[2. Try the demo](#2-try-the-demo) ·
[3. Connect your AI](#3-connect-your-ai) ·
[4. Try this first](#4-try-this-first) ·
[5. Switch on real data](#5-switch-on-real-data) ·
[Troubleshooting](#troubleshooting) ·
[What your AI can and cannot do](#what-your-ai-can-and-cannot-do)

---

## 1. Install

You need **Node.js 22.12 or newer** and **git**.

```bash
node --version   # v22.12.0 or newer
git --version
```

No Node yet? Install the LTS from [nodejs.org](https://nodejs.org), or on a Mac with Homebrew: `brew install node`.

Then:

```bash
git clone https://github.com/buildcoolshit/creator-mcp.git
cd creator-mcp
npm install
npm run build
pwd              # note this path: you'll paste it into your AI's config
```

`npm run build` creates `dist/src/index.js`, the file every AI client runs.

## 2. Try the demo

```bash
npm run demo
```

You should see five numbered sections (analytics, best time to post, comments, deadlines, captions) and, at the end, `✔ All 5 tools ran in mock mode`.

Prefer a normal Mac app? See [README → Mac app](../README.md#mac-app): it needs no Node or terminal at all.

Prefer clicking to reading JSON? Run `npm run app`: it opens the Creator MCP app in your browser with the same sample data, plus a **Your AIs** page that shows the exact setup for each AI below with your path already filled in.

That data is **sample data**. Every result says `source: "mock"`, and nothing has touched your accounts. Mock mode stays on until you set `CREATOR_MCP_MOCK=0`.

## 3. Connect your AI

Pick your AI. Every config below uses `/ABSOLUTE/PATH/TO/creator-mcp`: replace it with the path `pwd` printed in step 1.

### Claude Desktop (this computer)

1. Open the config file. On macOS: Claude → Settings → Developer → Edit Config, or directly:
   - macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
   - Windows: `%APPDATA%\Claude\claude_desktop_config.json`
2. Add `creator-mcp` inside `mcpServers`, keeping any servers already there:

   ```json
   {
     "mcpServers": {
       "creator-mcp": {
         "command": "node",
         "args": ["/ABSOLUTE/PATH/TO/creator-mcp/dist/src/index.js"],
         "env": { "CREATOR_MCP_MOCK": "1" }
       }
     }
   }
   ```

3. Quit Claude Desktop completely (⌘Q, not just closing the window) and open it again.
4. In a new chat, open the tools menu: you should see **creator-mcp** with 5 tools.

If it doesn't show up, see [Troubleshooting](#troubleshooting). The usual cause is the `node` path.

### Claude Code (this computer)

```bash
claude mcp add creator-mcp --scope user -e CREATOR_MCP_MOCK=1 -- node /ABSOLUTE/PATH/TO/creator-mcp/dist/src/index.js
claude mcp list          # creator-mcp should say "connected"
```

Inside Claude Code, `/mcp` shows the server and its tools.

### Codex (this computer)

Add this to `~/.codex/config.toml`. Do not create a second `[mcp_servers.creator-mcp]` block if one is already there.

```toml
[mcp_servers.creator-mcp]
command = "node"
args = ["/ABSOLUTE/PATH/TO/creator-mcp/dist/src/index.js"]
env = { CREATOR_MCP_MOCK = "1" }
```

Restart Codex, then run `/mcp` to check the server and its tools are listed.

### Cursor (this computer)

Open Cursor Settings → MCP → Add new MCP server. That edits `~/.cursor/mcp.json`; keep any other servers already in it:

```json
{
  "mcpServers": {
    "creator-mcp": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/creator-mcp/dist/src/index.js"],
      "env": { "CREATOR_MCP_MOCK": "1" }
    }
  }
}
```

The server should show a green dot and 5 tools in Cursor's MCP settings.

### Hosted clients: Claude Duet, claude.ai, ChatGPT

These apps run in the cloud, so they can't start a program on your computer, and they can't reach `127.0.0.1`. They need a public HTTPS address. Creator MCP gets one **only through Tailscale Funnel**, with a secret token in the URL.

Do these steps on the machine that runs Creator MCP: your computer, or your [dot](DOT.md).

**A. Install Tailscale and sign in.** Use [tailscale.com/download](https://tailscale.com/download), or the menu-bar app on a Mac. Then check:

```bash
tailscale status        # shows this machine and your tailnet
```

**B. Allow Funnel for your tailnet.** This is a one-time step. Run `tailscale funnel --bg 8787` once: if Funnel isn't enabled yet, it prints a link to the Tailscale admin console where you turn on HTTPS certificates and Funnel. Approve both, then continue.

**C. Make an access token and start Creator MCP in HTTP mode.**

```bash
cd /ABSOLUTE/PATH/TO/creator-mcp
echo "CREATOR_MCP_HTTP_TOKEN=$(openssl rand -hex 24)" >> .env
chmod 600 .env
npm run start:http      # serves http://127.0.0.1:8787/mcp; leave it running
```

`.env` is git-ignored. Keep the token private: anyone who has the full URL can use your tools.

**D. Publish it with Funnel** (in a second terminal):

```bash
tailscale funnel --bg 8787
tailscale funnel status   # shows https://<machine>.<tailnet>.ts.net
```

**E. Build your connector URL:**

```text
https://<machine>.<tailnet>.ts.net/mcp/<your CREATOR_MCP_HTTP_TOKEN>
```

Show your token with `grep CREATOR_MCP_HTTP_TOKEN .env`. Check the URL works before you add it anywhere. A `200` means it's ready:

```bash
curl -s -o /dev/null -w "%{http_code}\n" "https://<machine>.<tailnet>.ts.net/health"
```

**F. Add it to your app:**

- **Claude Duet:** Claude Duet uses the custom connectors on your Claude account. Add the connector on claude.ai (next item) or from Duet's own connections settings, then start a new Duet conversation and check that `creator-mcp` is listed among its tools.
- **Claude on claude.ai:** Settings → Connectors → **Add custom connector** → name `Creator MCP`, URL from step E → Add. In a chat, turn it on from the tools menu.
- **ChatGPT:** Settings → Apps → Advanced → **Developer mode** on → **Create app** → name `Creator MCP`, MCP server URL from step E, authentication **None** (the token is already in the URL) → Create.

**To stop sharing:** `tailscale funnel --https=443 off`, or stop `npm run start:http`. To cut off a URL that was shared, put a new `CREATOR_MCP_HTTP_TOKEN` in `.env` and restart: the old URL stops working at once.

### Another computer on your tailnet (no Funnel)

To use a Creator MCP that runs on your dot from Claude Code, Codex or Cursor on your laptop, stay inside your private tailnet with `tailscale serve`. It is not public. The full walkthrough is in [DOT.md](DOT.md). Short version (on the dot):

```bash
tailscale serve --bg 8787            # https://<dot>.<tailnet>.ts.net, tailnet only
```

On your laptop:

```bash
claude mcp add --transport http creator-mcp https://<dot>.<tailnet>.ts.net/mcp \
  --header "Authorization: Bearer <your CREATOR_MCP_HTTP_TOKEN>"
```

Cursor or another client that supports Streamable HTTP:

```json
{
  "mcpServers": {
    "creator-mcp": {
      "url": "https://<dot>.<tailnet>.ts.net/mcp",
      "headers": { "Authorization": "Bearer <your CREATOR_MCP_HTTP_TOKEN>" }
    }
  }
}
```

## 4. Try this first

Paste this into your AI once it's connected:

> Use creator-mcp. Call `best_time_to_post` for Instagram and tell me the best slot, the confidence, and the `source` it reports. Then call `track_deadlines` and list what's due this week. Don't draft or post anything.

A working setup answers with a best slot such as `Thu 19:00 (Asia/Kolkata)`, a confidence level, `source: mock`, and a short list of deadlines including a hackathon submission.

Then try the full question Creator MCP is built for:

> Why did my last reel flop? When should I post the next one? Draft the caption and remind me before the hackathon deadline.

## 5. Switch on real data

Do this only after the demo answers correctly.

1. Copy the template: `cp .env.example .env`. If you already have a `.env` from step 3, add to it instead.
2. Fill in **only** the connectors you use. Where to get each credential: [README → Real connectors](../README.md#real-connectors) and [connectors.md](connectors.md).
3. Set `CREATOR_MCP_MOCK=0`.
4. Restart your AI app (stdio) or `npm run start:http` (HTTP).

Results now say `source: "instagram"` and so on instead of `"mock"`. A connector you didn't fill in returns a clear error naming the missing env var. It never makes data up.

> In HTTP mode, real data **requires** `CREATOR_MCP_HTTP_TOKEN`. Without it, the server refuses to start.

## Troubleshooting

| What you see | What to do |
|---|---|
| `creator-mcp` doesn't appear in Claude Desktop | Quit fully (⌘Q) and reopen. Check the JSON is valid (no trailing commas) and that `dist/src/index.js` exists at that exact path (`npm run build`). Logs: `~/Library/Logs/Claude/mcp*.log`. |
| `node: command not found`, or the wrong Node version | Desktop apps don't load your shell profile. Run `which node` and put that full path in `"command"`. `node --version` must be 22.12 or newer. |
| Server starts then disconnects with JSON errors | Something printed to stdout. Creator MCP logs to stderr only; remove any `console.log` you added. |
| Every result says `source: "mock"` | That's mock mode, the default. Set `CREATOR_MCP_MOCK=0` and restart (step 5). |
| `MISSING_CREDENTIAL … INSTAGRAM_ACCESS_TOKEN` | Real mode is on but that connector isn't configured. Fill in that env var or set `CREATOR_MCP_MOCK=1`. |
| HTTP: `401 Unauthorized` | The bearer token is missing or wrong. Compare with `grep CREATOR_MCP_HTTP_TOKEN .env`. |
| HTTP: `404 Not found` on `/mcp/<token>` | The token in the URL is wrong (a wrong token looks like an unknown page on purpose). |
| `HTTP mode with real data … needs CREATOR_MCP_HTTP_TOKEN` | Add a token (step 3C) or go back to `CREATOR_MCP_MOCK=1`. |
| `tailscale funnel` prints an admin-console link | Funnel or HTTPS certificates aren't enabled for your tailnet yet. Open the link and approve, then rerun. |
| Hosted app says it can't reach the server | Check `npm run start:http` is still running, `tailscale funnel status` shows port 8787, and `curl https://<machine>.<tailnet>.ts.net/health` returns `200`. |
| Claude Duet doesn't list the tools | Start a new conversation after adding the connector. Check the connector is enabled on your Claude account and the URL passes the `curl` check. |

Run the server by hand to see its logs:

```bash
CREATOR_MCP_LOG_LEVEL=debug node dist/src/index.js           # stdio: waits silently, logs to stderr
npx @modelcontextprotocol/inspector node dist/src/index.js   # official MCP Inspector
```

## What your AI can and cannot do

- **Can:** read post analytics, rank posting slots, summarise comment themes, list deadlines, and draft captions.
- **Cannot:** post, edit, delete, reply, or change your calendar. v1 has **no write tools** at all.
- **Never sees:** your tokens. They stay in your environment, are never logged, and are never returned in results. Commenters appear by public handle only; nothing about them is stored.
- **Mock is always labelled:** if a result came from sample data, it says `source: "mock"`.

More detail: [security.md](security.md) · Running on a Linux dot: [DOT.md](DOT.md)
