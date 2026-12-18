"""Beszel widget relay.

Signs in to the Beszel hub as a read-only user and serves a trimmed,
password-free list of systems at /widget/systems for the phone widget.
The password only lives in this container's environment; it is never
logged or sent back to callers.
"""
import json
import os
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HUB = os.environ.get("BESZEL_URL", "http://beszel:8090").rstrip("/")
EMAIL = os.environ["BESZEL_EMAIL"]
PASSWORD = os.environ["BESZEL_PASSWORD"]
PORT = int(os.environ.get("PORT", "8099"))
CACHE_SECONDS = int(os.environ.get("CACHE_SECONDS", "20"))
# Only these stats leave the relay: CPU %, memory %, disk %, temperature, network.
KEEP = ("cpu", "mp", "dp", "dt", "bb", "b")
LIST = "/api/collections/systems/records?perPage=200&sort=name&fields=id,name,status,info"

lock = threading.Lock()
state = {"token": None, "body": None, "at": 0.0}


def call(path, payload=None, token=None):
    req = urllib.request.Request(HUB + path, method="POST" if payload is not None else "GET")
    req.add_header("Accept", "application/json")
    if payload is not None:
        req.add_header("Content-Type", "application/json")
        req.data = json.dumps(payload).encode()
    if token:
        req.add_header("Authorization", token)
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.load(r)


def login():
    state["token"] = call(
        "/api/collections/users/auth-with-password",
        {"identity": EMAIL, "password": PASSWORD},
    )["token"]


def fetch_systems():
    if not state["token"]:
        login()
    try:
        data = call(LIST, token=state["token"])
    except urllib.error.HTTPError as e:
        if e.code not in (401, 403):
            raise
        data = None
    # Beszel answers an expired sign-in with an empty list, not an error: sign in again once.
    if data is None or not data.get("items"):
        login()
        data = call(LIST, token=state["token"])
    items = [
        {
            "id": s.get("id"),
            "name": s.get("name"),
            "status": s.get("status"),
            "info": {k: v for k, v in (s.get("info") or {}).items() if k in KEEP},
        }
        for s in data.get("items", [])
    ]
    return json.dumps({"items": items, "totalItems": len(items)}).encode()


class Handler(BaseHTTPRequestHandler):
    server_version = "beszel-widget-relay"
    sys_version = ""

    def send(self, code, body, kind="application/json"):
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?", 1)[0].rstrip("/")
        if path in ("/health", "/widget/health"):
            return self.send(200, b'{"ok":true}')
        if path not in ("/systems", "/widget/systems"):
            return self.send(404, b'{"error":"not found"}')
        with lock:
            try:
                if state["body"] is None or time.time() - state["at"] > CACHE_SECONDS:
                    state["body"] = fetch_systems()
                    state["at"] = time.time()
                body = state["body"]
            except urllib.error.HTTPError as e:
                state["token"] = None
                code = "sign-in refused" if e.code in (400, 401, 403) else "hub error %d" % e.code
                print("relay:", code, flush=True)
                return self.send(502, json.dumps({"error": code}).encode())
            except Exception as e:  # hub down or unreachable
                print("relay: hub unreachable:", type(e).__name__, flush=True)
                return self.send(502, b'{"error":"hub unreachable"}')
        self.send(200, body)

    def log_message(self, fmt, *args):
        pass  # no access log: keeps request details out of docker logs


if __name__ == "__main__":
    print("relay: listening on port %d, hub %s" % (PORT, HUB), flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
