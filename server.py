#!/usr/bin/env python3
"""
Piyasa Takip - Local Development Server
Imports shared logic from market_data.py and serves static PWA files from public/.
"""

import json
import mimetypes
import os
import socket
import sys
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from market_data import build_chart_payload, build_markets_payload, search_assets

PORT = int(os.environ.get("PORT", "8080"))
PUBLIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "public")


class MarketHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        sys.stderr.write(f"[PiyasaTakip] {self.address_string()} - {format % args}\n")

    def _send_json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def _serve_static(self, rel_path):
        if rel_path in ("", "/"):
            rel_path = "index.html"
        rel_path = rel_path.lstrip("/")
        safe_path = os.path.normpath(os.path.join(PUBLIC_DIR, rel_path))
        if not safe_path.startswith(PUBLIC_DIR) or not os.path.isfile(safe_path):
            self.send_error(404, "Not Found")
            return

        ctype, _ = mimetypes.guess_type(safe_path)
        if safe_path.endswith(".json"):
            ctype = "application/manifest+json; charset=utf-8" if "manifest" in safe_path else "application/json; charset=utf-8"
        elif safe_path.endswith(".js"):
            ctype = "application/javascript; charset=utf-8"
        elif safe_path.endswith(".css"):
            ctype = "text/css; charset=utf-8"
        elif safe_path.endswith(".html"):
            ctype = "text/html; charset=utf-8"
        elif not ctype:
            ctype = "application/octet-stream"

        with open(safe_path, "rb") as f:
            data = f.read()

        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        if safe_path.endswith("sw.js") or safe_path.endswith("index.html"):
            self.send_header("Cache-Control", "no-cache")
        else:
            self.send_header("Cache-Control", "public, max-age=3600")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        if path == "/api/markets":
            extra = qs.get("extra", [""])[0].split(",") if "extra" in qs else []
            self._send_json(build_markets_payload(extra))
            return

        if path == "/api/chart":
            asset_id = qs.get("id", [""])[0]
            category = qs.get("category", [""])[0]
            range_key = qs.get("range", ["1d"])[0]
            self._send_json(build_chart_payload(asset_id, category, range_key))
            return

        if path == "/api/search":
            q = qs.get("q", [""])[0]
            self._send_json({"results": search_assets(q)})
            return

        if path == "/api/health":
            self._send_json({"ok": True, "ts": int(time.time() * 1000)})
            return

        self._serve_static(path)


def get_local_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def main():
    server = ThreadingHTTPServer(("0.0.0.0", PORT), MarketHandler)
    local_ip = get_local_ip()
    print("Piyasa Takip sunucusu çalışıyor:")
    print(f"  Mac:    http://localhost:{PORT}")
    print(f"  iPhone: http://{local_ip}:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nSunucu kapatılıyor...")
        server.server_close()


if __name__ == "__main__":
    main()
