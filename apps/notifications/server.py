#!/usr/bin/env python3
"""Private notification bridge for Gmail SMTP and OpenWA Easy API."""
import hmac
import json
import os
import re
import smtplib
import ssl
import time
from email.message import EmailMessage
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

TOKEN = os.environ.get("NOTIFICATION_SERVICE_TOKEN", "")
SMTP_HOST = os.environ.get("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.environ.get("SMTP_PORT", "587"))
SMTP_USER = os.environ.get("SMTP_USER", "")
SMTP_PASSWORD = os.environ.get("SMTP_PASSWORD", "")
MAIL_FROM = os.environ.get("MAIL_FROM", SMTP_USER)
OPENWA_BASE_URL = os.environ.get("OPENWA_BASE_URL", "http://openwa:8080").rstrip("/")
OPENWA_API_KEY = os.environ.get("OPENWA_API_KEY", "")
MAX_BODY = 16_384
RATE_WINDOW_SECONDS = 60
RATE_MAX = 30
_recent = {}

def json_response(handler, status, payload):
    body = json.dumps(payload, separators=(",", ":")).encode()
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json")
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Cache-Control", "no-store")
    handler.end_headers()
    handler.wfile.write(body)

def send_email(payload):
    if not all((SMTP_USER, SMTP_PASSWORD, MAIL_FROM)):
        raise RuntimeError("SMTP is not configured")
    recipient = payload.get("to")
    subject = payload.get("subject")
    text = payload.get("text")
    if not isinstance(recipient, str) or len(recipient) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", recipient):
        raise ValueError("Invalid email recipient")
    if not isinstance(subject, str) or not subject.strip() or len(subject) > 180:
        raise ValueError("Invalid email subject")
    if not isinstance(text, str) or not text.strip() or len(text) > 10000:
        raise ValueError("Invalid email body")
    message = EmailMessage()
    message["From"] = MAIL_FROM
    message["To"] = recipient
    message["Subject"] = subject
    message.set_content(text)
    context = ssl.create_default_context()
    with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20) as client:
        client.ehlo()
        client.starttls(context=context)
        client.ehlo()
        client.login(SMTP_USER, SMTP_PASSWORD)
        client.send_message(message)
    return {"accepted": True}

def send_whatsapp(payload):
    if not OPENWA_API_KEY:
        raise RuntimeError("OpenWA is not configured")
    phone = payload.get("to")
    text = payload.get("text")
    if not isinstance(phone, str) or not re.fullmatch(r"\+?[1-9][0-9]{7,14}", phone):
        raise ValueError("Recipient must be an international phone number")
    if not isinstance(text, str) or not text.strip() or len(text) > 4096:
        raise ValueError("Invalid WhatsApp message")
    chat_id = phone.lstrip("+") + "@c.us"
    body = json.dumps({"to": chat_id, "content": text}).encode()
    request = Request(
        OPENWA_BASE_URL + "/api/messages/sendText",
        data=body,
        headers={"Content-Type": "application/json", "X-API-Key": OPENWA_API_KEY},
        method="POST",
    )
    try:
        with urlopen(request, timeout=35) as response:
            result = json.loads(response.read(65536))
            if not isinstance(result, dict) or result.get("success") is not True:
                raise RuntimeError("OpenWA did not accept the message")
            return {"accepted": True, "messageId": str(result.get("data", ""))[:200]}
    except HTTPError as error:
        if error.code in (401, 403):
            raise RuntimeError("OpenWA authentication failed") from error
        if error.code == 503:
            raise RuntimeError("OpenWA session is not ready") from error
        raise RuntimeError("OpenWA rejected the message") from error
    except (URLError, TimeoutError) as error:
        raise RuntimeError("OpenWA service is unavailable") from error

class Handler(BaseHTTPRequestHandler):
    server_version = "RAHNotificationBridge/1.0"
    def log_message(self, fmt, *args):
        # Do not log request bodies, recipient addresses, or secrets.
        print("notification-bridge: " + (fmt % args), flush=True)

    def do_GET(self):
        if self.path == "/health/live":
            return json_response(self, 200, {"status": "ok"})
        if self.path == "/health/ready":
            smtp_ready = bool(SMTP_USER and SMTP_PASSWORD and MAIL_FROM)
            wa_ready = bool(OPENWA_API_KEY)
            return json_response(self, 200 if TOKEN and (smtp_ready or wa_ready) else 503,
                                 {"status": "ready" if TOKEN and (smtp_ready or wa_ready) else "not_ready",
                                  "smtpConfigured": smtp_ready, "openwaConfigured": wa_ready})
        return json_response(self, 404, {"error": "not_found"})

    def do_POST(self):
        if not TOKEN or not hmac.compare_digest(self.headers.get("X-Notification-Token", ""), TOKEN):
            return json_response(self, 401, {"error": "unauthorized"})
        now = time.monotonic()
        client_ip = self.client_address[0]
        recent = [stamp for stamp in _recent.get(client_ip, []) if now - stamp < RATE_WINDOW_SECONDS]
        if len(recent) >= RATE_MAX:
            return json_response(self, 429, {"error": "rate_limited"})
        recent.append(now)
        _recent[client_ip] = recent
        if self.path not in ("/v1/email/send", "/v1/whatsapp/send"):
            return json_response(self, 404, {"error": "not_found"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length < 2 or length > MAX_BODY:
                return json_response(self, 413, {"error": "invalid_body_size"})
            payload = json.loads(self.rfile.read(length))
            if not isinstance(payload, dict):
                return json_response(self, 400, {"error": "invalid_payload"})
            result = send_email(payload) if self.path == "/v1/email/send" else send_whatsapp(payload)
            return json_response(self, 200, result)
        except ValueError as error:
            return json_response(self, 400, {"error": str(error)})
        except Exception:
            # Provider detail and message contents are intentionally not returned or logged.
            return json_response(self, 502, {"error": "delivery_failed"})

if __name__ == "__main__":
    if not TOKEN:
        raise SystemExit("NOTIFICATION_SERVICE_TOKEN is required")
    ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "8090"))), Handler).serve_forever()
