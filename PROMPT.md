# The prompt

Paste this into a **new chat in the Claude app on your Android phone** (Pro, Max or Ultra plan, newest Opus or Sonnet model). Replace `https://beszel.example.com` with your own Beszel address first.

Set up the relay (README, steps 1 to 6) **before** you send it, so `/widget/systems` already answers.

---

```text
Make me an Android Home Screen widget called "Server Stats" for my self-hosted
Beszel server monitor.

DATA SOURCE
- Fetch https://beszel.example.com/widget/systems (no sign-in, no password, no key).
  It is a read-only relay in front of Beszel and returns:
  {"items":[{"id","name","status","info":{"cpu","dp","dt","bb","b","mp"}}],"totalItems"}
  - status: "up", "down", "paused" or "pending"
  - info.cpu = CPU %, info.dp = disk used %, info.dt = temperature in °C
    (missing on some systems), info.bb = network in BYTES per second
    (older agents send info.b in MB per second instead: use bb, else b × 1,000,000)
- A 502 means the relay can't reach the hub. An empty items list means no systems
  are shared with the relay user: show that, don't spin forever.
- The hub is only reachable over my VPN. If the fetch fails, say "Is the VPN on?".
- Refresh every 15 minutes, plus a refresh button.
- Sort: down first, then up, then pending, then paused; alphabetical within each.

LOOK
- Always dark, also when the phone is in light mode: near-black ground #0E0F0D,
  text #F3F4F0, soft text #B5B6B2, muted #9A9B97, control fill #2C2E2A.
- Top: a "Servers" label with a computer icon, a big hero "9 of 11 up"
  ("9/11 up" in narrow cells), and a round refresh button at the top right.
- Under it a "rack": one small pill per server, mint #8FE0BC when up,
  coral #FFB4AB when down, dark grey when paused or pending.
- Each server is a compact row with no wasted space between rows:
  a status dot, the name, the network speed (B/s, KB/s, MB/s, GB/s),
  then three DONUT RINGS: CPU %, Disk %, Temperature, with the number inside
  each ring and column headings "Net CPU Disk Temp" beside the rack.
  - CPU ring mint #8FE0BC (coral when ≥ 85%), disk ring sky #9CC7FF (coral when ≥ 90%).
  - Temperature ring ALWAYS follows these bands (in °C, rounded):
    0–40 green #5FD38A, 41–60 orange #FFB13B, 61–70 dark orange #FF7A1F,
    71 and up red #FF4D4D. No temperature: an empty ring with a dash.
  - Down and paused servers show "Down" (coral) or "Paused" instead of rings.
  - Tapping a row opens https://beszel.example.com/system/<name>.
- IMPORTANT: draw each row's three rings in ONE Canvas, with the three numbers
  laid over it in a Row. Separate ring nodes per value (or progress indicators)
  make the rows too heavy and the launcher cuts the list off with "N more".
- Sizes: large and wide show the one-line rows above; tall shows the name,
  then the three rings, then a "Net …" line; small shows the count, the rack
  and rows of name + "CPU x%"; very narrow cells show the values as text lines
  (temperature text in its band colour); a flat wide strip shows just the
  label, the count, the rack and refresh.
```

---

## Follow-ups that helped

If the first result isn't quite right, these are the changes that got the original widget to its final form, in order:

1. "Read the real data shape: network is `bb` in bytes per second, some systems are paused and some have no temperature."
2. "I want the widgets to be night mode, dark mode."
3. "I'm not happy with the wasted space. I want to see more systems closer together. Change the format to donut graphs."
4. "Make the dark mode darker. The temperature donut should always follow a colour code: green 0–40, orange 41–60, dark orange 61–70, red 71+."
5. If the list ends in "N more" with room to spare: "Draw each row's three rings in one Canvas so every row reaches the launcher."

## A shortcut

[`widget/widget.js`](widget/widget.js) is the finished widget code. You can attach it to the chat and say:

```text
Make me an Android widget from this widget.js. Change HUB to https://beszel.example.com
and keep everything else the same.
```
