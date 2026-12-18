"""Local test: a fake Beszel hub plus the relay, checked end to end."""
import json, os, subprocess, sys, threading, time, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

calls = {"login": 0}

class FakeHub(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        ok = body == {"identity": "relay@example.com", "password": "s3cret"}
        calls["login"] += 1
        out = json.dumps({"token": "tok%d" % calls["login"]} if ok else {"message": "bad"}).encode()
        self.send_response(200 if ok else 400); self.end_headers(); self.wfile.write(out)
    def do_GET(self):
        tok = self.headers.get("Authorization")
        # like Beszel: an old token gets 200 with an empty list
        items = [{"id": "a1", "name": "Dxp4800", "status": "up", "host": "10.0.0.9",
                  "users": ["u1"], "info": {"cpu": 5.86, "dp": 80.8, "dt": 61.85, "bb": 104701, "la": [0.2], "v": "0.18.8"}}] if tok == "tok%d" % calls["login"] else []
        out = json.dumps({"items": items}).encode()
        self.send_response(200); self.end_headers(); self.wfile.write(out)

hub = ThreadingHTTPServer(("127.0.0.1", 18090), FakeHub)
threading.Thread(target=hub.serve_forever, daemon=True).start()
env = dict(os.environ, BESZEL_URL="http://127.0.0.1:18090", BESZEL_EMAIL="relay@example.com", BESZEL_PASSWORD="s3cret", PORT="18099", CACHE_SECONDS="0")
p = subprocess.Popen([sys.executable, "-I", sys.argv[1]], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
time.sleep(0.8)
get = lambda path: json.load(urllib.request.urlopen("http://127.0.0.1:18099" + path))
r1 = get("/widget/systems")
assert r1["items"][0]["info"] == {"cpu": 5.86, "dp": 80.8, "dt": 61.85, "bb": 104701}, r1
assert "host" not in r1["items"][0] and "users" not in r1["items"][0]
calls["login"] += 1  # simulate the token expiring on the hub
r2 = get("/systems")
assert r2["items"] and calls["login"] == 3, (r2, calls)
assert get("/health") == {"ok": True}
p.terminate(); out = p.communicate()[0]
assert "s3cret" not in out and "tok" not in out, out
print("all relay checks passed; relay log:", out.strip())
