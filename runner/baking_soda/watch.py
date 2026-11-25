"""Zero-dependency HTTP + SSE live stream server for Baking Soda run_records.jsonl."""

from __future__ import annotations

from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import time
from typing import Any


def read_jsonl_records(records_path: Path) -> list[dict[str, Any]]:
    """Read complete JSON objects from a newline-delimited JSONL trace file."""
    if not records_path.is_file():
        return []
    out: list[dict[str, Any]] = []
    for raw in records_path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
            if isinstance(obj, dict):
                out.append(obj)
        except json.JSONDecodeError:
            # Ignore a partial trailing line currently being flushed.
            continue
    return out


def create_watch_server(
    records_path: Path,
    host: str = "127.0.0.1",
    port: int = 8765,
    poll_interval: float = 0.25,
) -> ThreadingHTTPServer:
    """Create a ThreadingHTTPServer exposing /health, /records, and /events (SSE)."""
    resolved = records_path.resolve()

    class WatchHandler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def _send_cors_headers(self) -> None:
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Cache-Control")
            self.send_header("Access-Control-Allow-Private-Network", "true")

        def _send_json(self, payload: dict[str, Any], status: int = HTTPStatus.OK) -> None:
            body = json.dumps(payload).encode("utf-8")
            self.send_response(status)
            self._send_cors_headers()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self) -> None:  # noqa: N802
            self.send_response(HTTPStatus.NO_CONTENT)
            self._send_cors_headers()
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self) -> None:  # noqa: N802
            path = self.path.split("?", 1)[0]
            if path == "/health":
                records = read_jsonl_records(resolved)
                self._send_json({"ok": True, "records": len(records), "file": str(resolved)})
                return

            if path == "/records":
                records = read_jsonl_records(resolved)
                self._send_json({"records": records})
                return

            if path == "/events":
                self.send_response(HTTPStatus.OK)
                self._send_cors_headers()
                self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                self.send_header("Cache-Control", "no-cache")
                self.send_header("Connection", "keep-alive")
                self.end_headers()

                sent = 0
                try:
                    while True:
                        records = read_jsonl_records(resolved)
                        if len(records) < sent:
                            sent = 0
                        while sent < len(records):
                            frame = f"event: record\ndata: {json.dumps(records[sent])}\n\n".encode("utf-8")
                            self.wfile.write(frame)
                            self.wfile.flush()
                            sent += 1
                        self.wfile.write(b": keepalive\n\n")
                        self.wfile.flush()
                        time.sleep(poll_interval)
                except (BrokenPipeError, ConnectionResetError, OSError):
                    return

            self._send_json({"error": "Not found"}, status=HTTPStatus.NOT_FOUND)

        def log_message(self, format: str, *args: Any) -> None:
            return

    server = ThreadingHTTPServer((host, port), WatchHandler)
    server.daemon_threads = True
    return server
