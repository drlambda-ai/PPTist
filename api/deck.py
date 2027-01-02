"""Vercel Python function: POST /api/deck {action: read|learn|turn, ...payload} -> JSON (see deck/service.py)."""
import json
import os
import sys
import traceback
from http.server import BaseHTTPRequestHandler

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from deck import blob, service  # noqa: E402

MAX_BODY_BYTES = 10 * 1024 * 1024


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        out = None
        try:
            length = int(self.headers.get("Content-Length", 0))
            if length < 0:
                raise blob.BadRequest("bad request: negative Content-Length")
            if length > MAX_BODY_BYTES:
                out, code = {"error": "request body too large"}, 413
            else:
                body = json.loads(self.rfile.read(length) or b"{}")
                if not isinstance(body, dict):
                    raise blob.BadRequest("bad request: body must be a JSON object")
        except blob.BadRequest as e:
            out, code = {"error": str(e)}, 400
        except ValueError as e:  # bad Content-Length or body (JSONDecodeError is a ValueError)
            out, code = {"error": f"bad request: {e}"}, 400
        try:
            if out is None:
                action = body.pop("action", "")
                if not isinstance(action, str):
                    raise blob.BadRequest("action must be a string")
                out, code = service.run(action, body), 200
        except blob.BadRequest as e:
            out, code = {"error": str(e)}, 400
        except Exception:
            traceback.print_exc()  # the body never reaches the logs; the 500 alone is undiagnosable
            out, code = {"error": "Internal server error"}, 500
        data = json.dumps(out, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
