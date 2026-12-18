// Beszel servers: online state, then CPU, disk and temperature as donut rings, and network, for each system.
// Reads a password-free list from the relay at /widget/systems, which signs in to the hub on the server.
// Always dark (near black), in light mode too. Each row draws its 3 rings in ONE Canvas, so all rows reach the launcher.
const HUB = "https://beszel.example.com"; // <- your Beszel URL (the relay is served under /widget/ on it)
const M = Modifier, { Normal, SemiBold } = FontWeight, middle = Alignment.CenterVertically, gap = Arrangement.spacedBy;
const dark = c => ColorProvider(c, c);
const K = { ground: dark("#0E0F0D"), ink: dark("#F3F4F0"), soft: dark("#B5B6B2"), muted: dark("#9A9B97"), accent: dark("#8FE0BC"), track: dark("#2C2E2A"), down: dark("#FFB4AB") };
// Ring colors (Canvas takes plain colors): CPU mint, disk sky, coral when high.
const RING = { cpu: "#8FE0BC", disk: "#9CC7FF", hot: "#FFB4AB", track: "#262824" };
// Temperature always by band, in °C: green to 40, orange 41-60, dark orange 61-70, red 71 and up.
const tempColor = c => { const t = Math.round(c); return t <= 40 ? "#5FD38A" : t <= 60 ? "#FFB13B" : t <= 70 ? "#FF7A1F" : "#FF4D4D"; };
const D = 36, G = 8; // ring size and gap in dp
// SYSTEM
const edge = ctx => (ctx.width < 150 || ctx.height < 130 ? 16 : 20);
const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...(more?.maxLines > 1 && size < 20 ? { lineHeight: size * 1.15 } : {}), ...more });
const label = (K, text, icon, m = M) => Row(m, { verticalAlignment: Alignment.CenterVertically, horizontalArrangement: Arrangement.spacedBy(6) }, icon ? Icon(icon, M.size(20), { tint: K.ink }) : null, say(text, 15, FontWeight.Normal, K.soft));
const heroSize = (value, room, most = 34) => [48, 34, 28].find(s => s <= most && [...String(value)].reduce((w, c) => w + (/[a-z .,:]/.test(c) ? 0.52 : c > '\u2E7F' ? 1 : 0.6), 0) * s <= room * 0.92) ?? 20;
const hero = (K, value, room, m = M, most = 34) => say(value, heroSize(value, room, most), FontWeight.Bold, K.ink, m, { maxLines: 1, autoSize: TextAutoSize.StepBased({ minFontSize: 15, maxFontSize: heroSize(value, room, most) }) });
const disc = (icon, says, onClick, fill, ink, m = M, size = 40, enabled = true) => FilledIconButton(m.size(size), { onClick, enabled, colors: IconButtonDefaults.filledIconButtonColors({ containerColor: fill, contentColor: ink }) }, Icon(icon, M.size(20), { bold: true, contentDescription: says }));
const num = v => (typeof v === "number" && isFinite(v) ? v : null);
const ORDER = { down: 0, up: 1, pending: 2, paused: 3 };

widget = {
  initialState: { rows: [], at: 0, failed: 0 }, refreshMinutes: 15,
  async load(ctx) {
    const r = await fetch(HUB + "/widget/systems");
    if (r.status === 502) throw new Error("The relay can't reach the hub");
    if (!r.ok) throw new Error("Relay error " + r.status);
    const body = await r.json();
    if (!Array.isArray(body?.items)) throw new Error("No systems list");
    if (!body.items.length) throw new Error("No systems shared with the relay user");
    // Network: "bb" is bytes a second; older agents send "b" in MB a second.
    ctx.state.rows = body.items.slice(0, 90).map(s => {
      const i = s.info || {}, bb = num(i.bb), b = num(i.b);
      return { id: String(s.id), name: String(s.name || "Server"), status: String(s.status || "pending"), cpu: num(i.cpu), disk: num(i.dp), temp: num(i.dt), bytes: bb ?? (b == null ? null : b * 1e6) };
    }).sort((a, b) => (ORDER[a.status] ?? 2) - (ORDER[b.status] ?? 2) || a.name.localeCompare(b.name));
    ctx.state.at = ctx.now; ctx.state.failed = 0;
  },
  actions: { async refresh(ctx) { try { await widget.load(ctx); } catch (e) { ctx.state.failed = (ctx.state.failed || 0) + 1; } } },
  render(ctx) {
    const E = edge(ctx), W = ctx.width, H = ctx.height, f = ctx.size, small = f === "small", flat = H < 190 && W >= 250;
    const rows = ctx.state.rows, up = rows.filter(r => r.status === "up").length, fahr = ctx.units.temperature === "fahrenheit";
    const nf = new Intl.NumberFormat(ctx.locale, { maximumFractionDigits: 0 }), nf1 = new Intl.NumberFormat(ctx.locale, { maximumFractionDigits: 1 });
    const net = v => (v == null ? "\u2013" : v >= 1e9 ? nf1.format(v / 1e9) + " GB/s" : v >= 1e6 ? nf1.format(v / 1e6) + " MB/s" : v >= 1e3 ? nf.format(v / 1e3) + " KB/s" : nf.format(v) + " B/s");
    const word = s => ({ up: "Up", down: "Down", paused: "Paused" })[s] ?? "Waiting";
    const tone = s => (s === "up" ? K.accent : s === "down" ? K.down : K.muted);
    const stale = ctx.state.at && ctx.now - ctx.state.at > 2 * 15 * 60000;
    const ago = () => { const m = Math.round((ctx.now - ctx.state.at) / 60000); return m < 60 ? m + "m ago" : m < 1440 ? Math.round(m / 60) + "h ago" : Math.round(m / 1440) + "d ago"; };
    const rowW = W - 2 * E, failed = ctx.loadError || ctx.state.failed, title = stale && W >= 170 ? ago() : "Servers";
    const refresh = disc("arrowClockwise", "Refresh", action("refresh"), K.track, K.ink, M, 40);
    const heroText = rows.length ? (W < 200 ? up + "/" + rows.length + " up" : up + " of " + rows.length + " up") : (failed ? "Offline" : "Loading");
    // The rack: 1 segment per server, lit when it is up, red when it is down.
    const rackSays = M.semantics({ contentDescription: rows.length ? up + " of " + rows.length + " servers online" : "No servers yet" });
    const rack = m => Row(m.height(10).then(rackSays), { horizontalArrangement: gap(rows.length > 12 ? 2 : 4) },
      rows.length ? rows.slice(0, 24).map(r => Box(M.weight(1).fillMaxHeight().background(r.status === "up" ? K.accent : r.status === "down" ? K.down : K.track, CircleShape)))
        : [Box(M.weight(1).fillMaxHeight().background(K.accent, CircleShape)), Box(M.weight(3).fillMaxHeight().background(K.track, CircleShape))]);
    const dot = r => Box(M.size(10).background(tone(r.status), CircleShape));
    const pctTxt = v => (v == null ? "\u2013" : nf.format(v));
    const tempTxt = (v, deg = true) => (v == null ? "\u2013" : nf.format(fahr ? v * 9 / 5 + 32 : v) + (deg ? "\u00B0" : ""));
    // The 3 donuts of a row in one Canvas (CPU, disk, temperature), their numbers laid over it.
    const rings = (r, sz = D) => {
      const w = 3 * sz + 2 * G, R = sz / 2 - 2;
      const vals = [
        [r.cpu, r.cpu >= 85 ? RING.hot : RING.cpu, pctTxt(r.cpu)],
        [r.disk, r.disk >= 90 ? RING.hot : RING.disk, pctTxt(r.disk)],
        [r.temp, r.temp == null ? RING.track : tempColor(r.temp), tempTxt(r.temp, sz >= 32)],
      ];
      const says = "CPU " + pctTxt(r.cpu) + " percent, disk " + pctTxt(r.disk) + " percent, " + (r.temp == null ? "no temperature" : "temperature " + tempTxt(r.temp) + (fahr ? "F" : "C"));
      return Box(M.size(w, sz).semantics({ contentDescription: says }), { contentAlignment: Alignment.CenterStart },
        Canvas(M.size(w, sz), { viewport: [w, sz] }, d => vals.forEach(([v, c], i) => {
          const cx = sz / 2 + i * (sz + G), cy = sz / 2;
          d.drawCircle({ color: RING.track, radius: R, center: Offset(cx, cy), style: Stroke({ width: 3 }) });
          if (v != null && v > 0) d.drawArc({ color: c, startAngle: -90, sweepAngle: Math.max(6, Math.min(1, v / 100) * 360), useCenter: false, topLeft: Offset(cx - R, cy - R), size: Size(2 * R, 2 * R), style: Stroke({ width: 3, cap: StrokeCap.Round }) });
        })),
        Row(M.size(w, sz), { verticalAlignment: middle, horizontalArrangement: gap(G) },
          vals.map(([, , t]) => say(t, 11, SemiBold, K.ink, M.width(sz).padding({ horizontal: 6 }), { fontFeatureSettings: "tnum", textAlign: TextAlign.Center, autoSize: TextAutoSize.StepBased({ minFontSize: 7, maxFontSize: 11 }) }))));
    };
    const heads = (names, w) => names.map(([t, wide]) => say(t, 13, Normal, K.muted, M.width(wide ?? w), { textAlign: TextAlign.Center, autoSize: TextAutoSize.StepBased({ minFontSize: 9, maxFontSize: 13 }) }));
    const empty = m => Column(m, { verticalArrangement: Arrangement.Center }, say(failed ? "Is the VPN on?" : "Asking the hub", 15, Normal, K.soft, M, { maxLines: 2 }));
    const root = x => Surface({ color: K.ground, contentColor: K.ink }, x);
    const list = (rowOf, spacing) => Column(M.weight(1).fillMaxWidth(), LazyColumn(M.fillMaxSize(), { verticalArrangement: gap(spacing) }, items(rows, { key: r => r.id }, rowOf())));
    if (flat) return root(Row(M.fillMaxSize().padding({ horizontal: E, vertical: H < 130 ? 8 : 12 }), { horizontalArrangement: gap(12), verticalAlignment: middle },
      Column(M.weight(1), { verticalArrangement: gap(H < 130 ? 2 : 4) }, label(K, title), say(heroText, 20, FontWeight.Bold, K.ink), Spacer(M.height(2)), rack(M.fillMaxWidth())), refresh));
    const headBlock = most => W < 170
      ? Column(M.fillMaxWidth(), { verticalArrangement: gap(2) }, Row(M.fillMaxWidth(), { verticalAlignment: middle, horizontalArrangement: gap(8) }, say(title, 13, Normal, K.soft, M.weight(1)), disc("arrowClockwise", "Refresh", action("refresh"), K.track, K.ink, M, 36)), hero(K, heroText, rowW, M, most))
      : Row(M.fillMaxWidth(), { verticalAlignment: Alignment.Top, horizontalArrangement: gap(8) },
        Column(M.weight(1), { verticalArrangement: gap(2) }, label(K, title, W >= 200 ? "computer" : null), hero(K, heroText, rowW - 48, M, most)), refresh);
    // Small: the count, the rack, and rows of name and CPU.
    if (small) {
      const srow = () => r => Column(M.fillMaxWidth(), { verticalArrangement: gap(2) },
        say(r.name, 13, SemiBold, K.ink, M.fillMaxWidth(), { maxLines: 2 }),
        Row({ verticalAlignment: middle, horizontalArrangement: gap(6) }, dot(r), say(r.status === "up" ? "CPU " + pctTxt(r.cpu) + "%" : word(r.status), 13, Normal, r.status === "down" ? K.down : K.soft)));
      return root(Column(M.fillMaxSize().padding(E), headBlock(28), Spacer(M.height(8)), rack(M.fillMaxWidth()), Spacer(M.height(8)),
        rows.length ? list(srow, 6) : empty(M.weight(1).fillMaxWidth())));
    }
    // Wide rows (wide and large with room): dot, name, network, then 3 rings on one line.
    if (rowW >= 300) {
      const NW = 64, cols = [["Net", NW], ["CPU"], ["Disk"], ["Temp"]];
      const lrow = () => r => Row(M.fillMaxWidth().heightIn({ min: D + 4 }).clickable(openUrl(HUB + "/system/" + encodeURIComponent(r.name))), { verticalAlignment: middle, horizontalArrangement: gap(8) },
        dot(r), say(r.name, 15, SemiBold, K.ink, M.weight(1), { maxLines: 3 }),
        r.status === "up" ? [say(net(r.bytes), 13, Normal, K.soft, M.width(NW), { textAlign: TextAlign.End, fontFeatureSettings: "tnum" }), rings(r)]
          : say(word(r.status), 13, SemiBold, r.status === "down" ? K.down : K.soft, M.width(NW + 3 * D + 3 * G), { textAlign: TextAlign.End }));
      const labelsRow = m => Row(m, { verticalAlignment: middle, horizontalArrangement: gap(G) }, rows.length ? rack(M.weight(1)) : Spacer(M.weight(1)), heads(cols, D));
      const top = f === "wide"
        ? Row(M.fillMaxWidth(), { verticalAlignment: middle, horizontalArrangement: gap(12) }, say(heroText, 20, FontWeight.Bold, K.ink, M.weight(1)), refresh)
        : headBlock(34);
      return root(Column(M.fillMaxSize().padding(E), top, Spacer(M.height(f === "wide" ? 6 : 10)), labelsRow(M.fillMaxWidth()), Spacer(M.height(6)),
        rows.length ? list(lrow, 4) : empty(M.weight(1).fillMaxWidth())));
    }
    // Narrow rows (tall, and small cells of wide or large): name, then 3 rings and the network.
    const sz = Math.min(D, Math.floor((rowW - 2 * G) / 3));
    const srow = () => r => Column(M.fillMaxWidth().clickable(openUrl(HUB + "/system/" + encodeURIComponent(r.name))), { verticalArrangement: gap(4) },
      Row(M.fillMaxWidth(), { verticalAlignment: middle, horizontalArrangement: gap(8) }, dot(r), say(r.name, 13, SemiBold, K.ink, M.weight(1), { maxLines: 3 })),
      r.status !== "up" ? say(word(r.status), 13, SemiBold, r.status === "down" ? K.down : K.soft)
        : sz >= 32 ? rings(r, sz)
        : [say("CPU " + pctTxt(r.cpu) + "%", 13, Normal, K.soft), say("Disk " + pctTxt(r.disk) + "%", 13, Normal, K.soft), r.temp == null ? null : say(tempTxt(r.temp) + (fahr ? "F" : "C"), 13, SemiBold, dark(tempColor(r.temp)))],
      r.status === "up" ? say("Net " + net(r.bytes), 13, Normal, K.soft) : null);
    return root(Column(M.fillMaxSize().padding(E), headBlock(34), Spacer(M.height(10)), rack(M.fillMaxWidth()), Spacer(M.height(8)),
      sz >= 32 ? [Row({ horizontalArrangement: gap(G) }, heads([["CPU"], ["Disk"], ["Temp"]], sz)), Spacer(M.height(4))] : null,
      rows.length ? list(srow, 12) : empty(M.weight(1).fillMaxWidth())));
  },
};
