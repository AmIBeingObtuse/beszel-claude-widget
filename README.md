# Beszel Server Stats: an Android widget made by Claude

A dark Android home-screen widget for your self-hosted [Beszel](https://github.com/henrygd/beszel) monitor. It shows how many servers are up, plus each server's **CPU, disk, temperature and network**, with donut rings and colour-coded temperatures.

The widget is made by asking the **Claude app** for it (Claude's home-screen widgets, in beta). This repo gives you the exact prompt and a small **read-only relay container**, so the widget never needs your Beszel password.

![Server Stats widget in small, wide, tall and large sizes](docs/preview.png)

*The preview renders temperatures in °F. Your phone uses its own unit setting. The ring colours always follow the °C bands below.*

---

## Contents

- [How it works](#how-it-works)
- [What you need](#what-you-need)
- [Set up the relay](#set-up-the-relay) (steps 1–6)
- [Make the widget in Claude](#make-the-widget-in-claude) (step 7)
- [GrapheneOS notes](#grapheneos-notes)
- [Troubleshooting](#troubleshooting)
- [Security notes](#security-notes)
- [Files](#files)

---

## How it works

```
Phone (Claude app widget)
   │  GET https://beszel.example.com/widget/systems      ← no password, VPN only
   ▼
Reverse proxy (Caddy / Nginx Proxy Manager / Traefik)
   │  /widget/*  →  beszel-widget-relay:8099
   ▼
beszel-widget-relay (this repo, ~120 lines of Python, no dependencies)
   │  signs in as a READ-ONLY Beszel user (password stays in .env on the server)
   ▼
Beszel hub (PocketBase)  →  /api/collections/systems/records
```

**Why a relay?** Beszel's API needs sign-in, and a Claude widget can't store a password. Opening Beszel's API rules doesn't work either:

- Beszel rewrites the `systems` collection's API rules every time the hub starts, so any change you make is undone on the next restart.
- Its list rule acts as a filter, so a request without sign-in gets `200` with an **empty list** rather than an error.

The relay signs in on the server and passes on only `id`, `name`, `status` and the stats the widget uses (`cpu`, `mp`, `dp`, `dt`, `bb`, `b`). It never passes on hosts, IPs, users or tokens.

---

## What you need

- A Beszel hub running in Docker, reachable over HTTPS through a reverse proxy (this guide assumes VPN-only access).
- SSH access to the machine running the hub.
- An Android phone on **Android 12+** with the **newest Claude app** and a **Pro, Max or Ultra** plan. Widgets are in beta.

> **Where to run things:** every command below says which machine and which folder to run it in.

---

## Set up the relay

### 1. Create a read-only Beszel user

**Where:** in your browser, on Beszel's PocketBase admin page at `https://beszel.example.com/_/`.

1. Go to **Collections → users → New record**. Use the **users** collection, *not* Superusers.
2. Set an email (for example `widget@example.com`) and a strong password.
3. Turn **Verified** on. If you skip this, sign-in is refused.
4. Set **role** to `readonly`.
5. Share your systems with the new user, either way:
   - add `SHARE_ALL_SYSTEMS=true` to the hub container's environment and restart it, **or**
   - open each record in **Collections → systems** and add the user to its **users** field.

### 2. Put the files on the server and create `.env`

**Where:** SSH session on the Beszel server.

```bash
git clone https://github.com/AmIBeingObtuse/beszel-claude-widget.git ~/beszel-claude-widget
cd ~/beszel-claude-widget/relay
```

**Where:** same SSH session, inside `~/beszel-claude-widget/relay`. This writes `.env` and keeps the password hidden while you type it:

```bash
umask 077
printf 'BESZEL_EMAIL=%s\n' 'widget@example.com' > .env
read -rsp 'Relay user password: ' P; echo
printf 'BESZEL_PASSWORD=%s\n' "$P" >> .env; unset P
```

Check it without showing the password (same place):

```bash
sed 's/=.*/=****/' .env
```

You should see `BESZEL_EMAIL=****` and `BESZEL_PASSWORD=****`.

### 3. Point the relay at Beszel's Docker network

**Where:** SSH session on the Beszel server, any folder. Use `sudo` if your user isn't in the `docker` group.

```bash
sudo docker ps --format '{{.Names}}' | grep -i beszel
sudo docker inspect beszel --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{"\n"}}{{end}}'
```

**Where:** inside `~/beszel-claude-widget/relay`. Replace `beszel_default` with the network name printed above:

```bash
sed -i 's/name: CHANGE_ME.*/name: beszel_default/' docker-compose.yml && grep -n -A3 '^networks:' docker-compose.yml
```

If your hub container isn't called `beszel`, also change `BESZEL_URL` in `docker-compose.yml`.

### 4. Start it

**Where:** inside `~/beszel-claude-widget/relay`.

```bash
sudo docker compose up -d
sudo docker logs beszel-widget-relay
```

You should see `relay: listening on port 8099, hub http://beszel:8090`. The log never shows the password or the sign-in token.

### 5. Test that it reaches Beszel

**Where:** SSH session on the Beszel server, any folder.

```bash
sudo docker exec beszel-widget-relay wget -qO- http://127.0.0.1:8099/widget/systems | head -c 400; echo
```

| You see | Meaning |
|---|---|
| `{"items": [{"id": ..., "name": ...` | Working ✅ |
| 502, and `relay: sign-in refused` in `docker logs` | Wrong email or password, user not **Verified**, or it's a Superuser instead of a `users` record |
| 502, and `relay: hub unreachable` in the logs | Wrong network name or `BESZEL_URL` |
| `{"items": []}` | No systems are shared with the read-only user |

After editing `.env`, recreate the container (inside `~/beszel-claude-widget/relay`): `sudo docker compose up -d --force-recreate`

### 6. Route `/widget/` through your reverse proxy

**Caddy.** **Where:** your Caddyfile.

```caddy
beszel.example.com {
    handle /widget/* {
        reverse_proxy beszel-widget-relay:8099
    }
    reverse_proxy beszel:8090
}
```

**Nginx Proxy Manager.** **Where:** the NPM web admin.

1. First publish the relay's port. **Where:** inside `~/beszel-claude-widget/relay` on the Beszel server:
   ```bash
   sed -i 's/^    # ports:/    ports:/; s/^    #   - "8099:8099"/      - "8099:8099"/' docker-compose.yml
   sudo docker compose up -d
   hostname -I
   ```
2. In NPM, go to **Hosts → Proxy Hosts**, open your Beszel host's **⋮ → Edit**, then **Custom Locations → Add location**:
   - Location: `/widget/`
   - Scheme: `http`
   - Forward Hostname / IP: the server's LAN IP from `hostname -I`
   - Forward Port: `8099`
3. Click **Save**. The host's existing access list also covers `/widget/`.
4. In your firewall, allow only the NPM host to reach port 8099 on that server. Docker can bypass `ufw`.

**Traefik.** **Where:** add labels to the relay service in `docker-compose.yml`, and join it to Traefik's network.

```yaml
    labels:
      - traefik.enable=true
      - traefik.http.routers.beszel-widget.rule=Host(`beszel.example.com`) && PathPrefix(`/widget/`)
      - traefik.http.routers.beszel-widget.entrypoints=websecure
      - traefik.http.routers.beszel-widget.tls=true
      - traefik.http.services.beszel-widget.loadbalancer.server.port=8099
```

**Test.** **Where:** the browser on your phone, with the VPN on. Open `https://beszel.example.com/widget/systems`. You should see JSON listing your servers.

---

## Make the widget in Claude

### 7. Ask Claude for it

**Where:** the Claude app on your Android phone.

1. Open [**PROMPT.md**](PROMPT.md), copy the prompt, and replace `https://beszel.example.com` with your address.
2. Start a **new chat** (not Incognito) and paste the prompt. The newest Opus or Sonnet model works best.
3. When the widget card appears, tap **Allow**. That lets the widget reach your Beszel host.
4. Tap **Add to home screen**, then resize it. Large shows the most servers.

**Shortcut:** attach [`widget/widget.js`](widget/widget.js) to the chat and ask Claude to make an Android widget from it with your `HUB` address. That's the exact finished code.

**Updates:** about every 15 minutes, plus the refresh button. A phone that's idle on battery updates later, and Battery Saver pauses updates. Widgets keep working for up to about a week without opening Claude.

---

## GrapheneOS notes

These settings are all under **Settings → Apps → Claude**.

- **Exploit protection → WebView JIT → Allowed.** Without it, the widget doesn't load on GrapheneOS. Leave the other exploit protections as they are unless it still fails. You can't swap the WebView: GrapheneOS only allows Vanadium.
- **Network permission:** must be on.
- **Battery → Unrestricted:** keeps the 15-minute updates on time.
- **VPN:** use **Always-on VPN** (Settings → Network & internet → VPN → ⚙). If Claude is in a work profile or Private Space, the VPN must run there too.

---

## Troubleshooting

**The list ends in "N more" even though there's room.**
The Claude app has a limit on how much each widget can send to the launcher. Each separate ring, or a built-in progress indicator, counts as a heavy item. The fix is to draw all three rings of a row in **one Canvas** and lay the numbers over it. The prompt and `widget.js` already do this. If Claude's version shows "N more", tell it: *"Draw each row's three rings in one Canvas so every row reaches the launcher."*

**The widget says "Is the VPN on?"**
The phone couldn't reach the relay. Turn the VPN on and tap refresh.

**The widget says "No systems shared with the relay user".**
See step 1.5.

**A 403 in the phone's browser.**
Your proxy's access list is blocking the VPN's address range.

**Can a widget stretch across both halves of a Pixel Fold's inner screen?**
Not with the stock launcher: the inner screen is two pages side by side. Smart Launcher or Octopi let the inner screen have its own full-width grid.

---

## Security notes

- The password lives only in `relay/.env` on the server, with mode 600. `.gitignore` excludes it, so **never commit `.env`**.
- The relay uses a **read-only** Beszel user, runs as `nobody` with a read-only filesystem, keeps no access log, and only answers `GET /widget/systems` and `/widget/health`.
- It passes on only names, status and the widget's stats: no hosts, IPs, users or tokens.
- Anyone who can reach `/widget/` can read those stats. Keep it behind your VPN and your proxy's access list.
- Beszel's API format [may change in minor releases](https://beszel.dev/guide/rest-api). If an update breaks the widget, check the relay's JSON first.

---

## Files

| Path | What it is |
|---|---|
| [`PROMPT.md`](PROMPT.md) | The prompt for the Claude app, plus follow-ups that helped |
| [`relay/relay.py`](relay/relay.py) | The relay: Python standard library only, no dependencies |
| [`relay/docker-compose.yml`](relay/docker-compose.yml) | Runs the relay on Beszel's Docker network |
| [`relay/.env.example`](relay/.env.example) | Template for the read-only user's sign-in |
| [`relay/test_relay.py`](relay/test_relay.py) | Local test against a fake hub: `python3 -I relay/test_relay.py relay/relay.py` |
| [`widget/widget.js`](widget/widget.js) | The finished widget code: change `HUB` to your address |
| [`docs/preview.png`](docs/preview.png) | Preview of the four sizes (sample data) |

---

*Not affiliated with Beszel or Anthropic. Claude's home-screen widgets are in beta, so features and limits may change.*
