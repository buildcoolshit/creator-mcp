# Run Creator MCP on a dot

A **dot** is an always-on Linux machine you own: a home server, a Raspberry Pi 5, or a small cloud VM. Running Creator MCP there means it's available 24/7 to every AI you use, even when your laptop is closed.

How it fits together:

```text
Claude Code / Codex / Cursor on your laptop ──(your private tailnet: tailscale serve)──┐
Claude Duet / claude.ai / ChatGPT ──────────────(public HTTPS: tailscale funnel)───────┤
                                                                                       ▼
                                             dot: Creator MCP on 127.0.0.1:8787 (token required)
```

The dot opens **no ports**. Creator MCP binds to `127.0.0.1` only, and Tailscale is the one way in.

## 1. Prerequisites (on the dot)

Debian or Ubuntu:

```bash
sudo apt-get update && sudo apt-get install -y git curl openssl
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
node --version            # v22.12.0 or newer
```

Fedora: `sudo dnf install -y git openssl nodejs22`, or use the NodeSource setup script for your distro.

Install Tailscale and join your tailnet:

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
tailscale status          # the dot and your laptop should both be listed
```

## 2. Install Creator MCP

```bash
git clone https://github.com/buildcoolshit/creator-mcp.git ~/creator-mcp
cd ~/creator-mcp
npm ci
npm run build
npm run demo              # must end with "All 5 tools ran in mock mode"
```

## 3. Configure (secrets stay on the dot)

```bash
mkdir -p ~/.config/creator-mcp && chmod 700 ~/.config/creator-mcp
cat > ~/.config/creator-mcp/env <<EOF
CREATOR_MCP_MOCK=1
CREATOR_MCP_HTTP_PORT=8787
CREATOR_MCP_HTTP_TOKEN=$(openssl rand -hex 24)
EOF
chmod 600 ~/.config/creator-mcp/env
```

Keep mock mode on until everything below works. Then add your connector credentials to the same file (names in [.env.example](../.env.example)) and set `CREATOR_MCP_MOCK=0`. In HTTP mode, real data needs the token; without one the server refuses to start.

## 4. Run it as a service

A process you start in a terminal stops when you log out, so install a systemd **user** service:

```bash
mkdir -p ~/.config/systemd/user
cat > ~/.config/systemd/user/creator-mcp.service <<EOF
[Unit]
Description=Creator MCP (HTTP mode)
After=network-online.target

[Service]
WorkingDirectory=%h/creator-mcp
EnvironmentFile=%h/.config/creator-mcp/env
ExecStart=$(command -v node) %h/creator-mcp/dist/src/index.js --http
Restart=on-failure

[Install]
WantedBy=default.target
EOF

systemctl --user daemon-reload
systemctl --user enable --now creator-mcp
sudo loginctl enable-linger "$USER"     # keep it running after you log out
```

Check it:

```bash
systemctl --user status creator-mcp                    # active (running)
curl -s http://127.0.0.1:8787/health                   # {"status":"ok",...,"mode":"mock"}
journalctl --user -u creator-mcp -n 50                 # logs (tokens are never logged)
```

## 5. Make it reachable through Tailscale

**Only your own devices** (laptop → dot): recommended.

```bash
tailscale serve --bg 8787
tailscale serve status        # https://<dot>.<tailnet>.ts.net → 127.0.0.1:8787
```

From your laptop (it must be on the same tailnet):

```bash
curl -s https://<dot>.<tailnet>.ts.net/health
```

Then connect your AI with the URL `https://<dot>.<tailnet>.ts.net/mcp` and the header `Authorization: Bearer <token>`. Claude Code, Cursor and generic configs: [SETUP.md → Another computer on your tailnet](SETUP.md#another-computer-on-your-tailnet-no-funnel).

**Claude Duet, claude.ai or ChatGPT** (cloud apps): use Funnel instead, which makes the address public.

```bash
tailscale funnel --bg 8787
tailscale funnel status
```

Connector URL: `https://<dot>.<tailnet>.ts.net/mcp/<token>`. Adding it to each app: [SETUP.md → Hosted clients](SETUP.md#hosted-clients-claude-duet-claudeai-chatgpt).

Show your token on the dot with `grep CREATOR_MCP_HTTP_TOKEN ~/.config/creator-mcp/env`. Never paste it into a chat or commit it.

## Mac + dot together

You can run both: Claude Desktop on your Mac starts its own local copy over stdio, while the dot serves your phone and cloud apps around the clock. They don't sync anything with each other. Each copy reads straight from the official APIs with its own credentials, and v1 stores no history, so there is nothing to keep in step.

To make the dot the single source for every client, skip the local copy and point your Mac clients at the dot's `tailscale serve` URL instead.

## Update, rotate, remove

```bash
# Update
cd ~/creator-mcp && git pull && npm ci && npm run build && systemctl --user restart creator-mcp

# Rotate the token: old URLs and headers stop working at once
sed -i "s/^CREATOR_MCP_HTTP_TOKEN=.*/CREATOR_MCP_HTTP_TOKEN=$(openssl rand -hex 24)/" ~/.config/creator-mcp/env
systemctl --user restart creator-mcp

# Stop sharing
tailscale funnel --https=443 off      # or: tailscale serve reset

# Remove
systemctl --user disable --now creator-mcp
rm ~/.config/systemd/user/creator-mcp.service
```

## Troubleshooting

| What you see | What to do |
|---|---|
| `systemctl --user` says "Failed to connect to bus" | You're in a `sudo`/`su` shell. Log in as the user over SSH, or run `export XDG_RUNTIME_DIR=/run/user/$(id -u)`. |
| Service exits straight away | `journalctl --user -u creator-mcp -n 50`. The most common causes: Node older than 22.12, `npm run build` not run, or real mode without a token. |
| `curl …/health` works on the dot but not from the laptop | Check the laptop shows up in `tailscale status`, and that `tailscale serve status` lists port 8787. |
| `tailscale funnel` prints a link | Enable HTTPS certificates and Funnel for your tailnet in the admin console (one-time), then rerun. |
| `401 Unauthorized` | The bearer token doesn't match the one in `~/.config/creator-mcp/env`. |
