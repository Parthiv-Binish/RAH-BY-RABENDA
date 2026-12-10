#!/usr/bin/env python3
"""Private notification bridge for Gmail SMTP and rmyndharis/OpenWA."""
import hmac
import hashlib
from contextlib import contextmanager
import json
import os
import re
import smtplib
import sqlite3
import ssl
import time
import threading
from urllib.parse import quote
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
OPENWA_BASE_URL = os.environ.get("OPENWA_BASE_URL", "http://openwa:2785/api").rstrip("/")
OPENWA_API_KEY = os.environ.get("OPENWA_API_KEY", "")
OPENWA_SESSION_NAME = os.environ.get("OPENWA_SESSION_NAME", "rah-by-rabenda").strip()
_openwa_session_id = None
_openwa_session_started = False
_openwa_session_lock = threading.Lock()
IDEMPOTENCY_DB_PATH = os.environ.get("IDEMPOTENCY_DB_PATH", "/data/notifications.sqlite3")
MAX_BODY = 16_384
RATE_WINDOW_SECONDS = 60
RATE_MAX = 30
_recent = {}

@contextmanager
def idempotency_db():
    directory = os.path.dirname(IDEMPOTENCY_DB_PATH)
    if directory:
        os.makedirs(directory, exist_ok=True)
    connection = sqlite3.connect(IDEMPOTENCY_DB_PATH, timeout=10)
    connection.execute("""CREATE TABLE IF NOT EXISTS notification_sends (
        idempotency_key TEXT PRIMARY KEY,
        payload_hash TEXT NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('sending','sent','retryable','failed')),
        response_json TEXT,
        created_at INTEGER NOT NULL
    )""")
    connection.execute("DELETE FROM notification_sends WHERE created_at < ?", (int(time.time()) - 30 * 24 * 60 * 60,))
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()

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
        raise RetryableDeliveryError("SMTP is not configured")
    recipient = payload.get("to")
    subject = payload.get("subject")
    text = payload.get("text")
    if not isinstance(recipient, str) or len(recipient) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", recipient):
        raise ValueError("Invalid email recipient")
    if not isinstance(subject, str) or not subject.strip() or len(subject) > 180 or chr(13) in subject or chr(10) in subject:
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

def openwa_request(path, payload=None, method=None, extra_headers=None):
    if not OPENWA_API_KEY:
        raise RetryableDeliveryError("OpenWA is not configured")
    data = None if payload is None else json.dumps(payload).encode()
    request = Request(
        OPENWA_BASE_URL + "/" + path.lstrip("/"),
        data=data,
        headers={"X-API-Key": OPENWA_API_KEY, **({"Content-Type": "application/json"} if data is not None else {}), **(extra_headers or {})},
        method=method or ("POST" if data is not None else "GET"),
    )
    with urlopen(request, timeout=25) as response:
        raw = response.read(65536)
        if not raw:
            return {}
        result = json.loads(raw)
        if not isinstance(result, (dict, list)):
            raise RuntimeError("OpenWA returned an invalid response")
        return result


def ensure_openwa_session():
    global _openwa_session_id, _openwa_session_started
    if not OPENWA_SESSION_NAME:
        raise RetryableDeliveryError("OpenWA session name is not configured")
    with _openwa_session_lock:
        if _openwa_session_id and _openwa_session_started:
            return _openwa_session_id
        try:
            sessions = openwa_request("sessions?limit=100&offset=0")
        except HTTPError as error:
            if error.code in (429, 503):
                raise RetryableDeliveryError("OpenWA service is temporarily unavailable") from error
            raise RuntimeError("OpenWA session lookup failed") from error
        except URLError as error:
            raise RetryableDeliveryError("OpenWA service is temporarily unavailable") from error
        if isinstance(sessions, dict):
            sessions = sessions.get("sessions", sessions.get("data", []))
        if not isinstance(sessions, list):
            raise RetryableDeliveryError("OpenWA session directory is unavailable")
        session = next((item for item in sessions if isinstance(item, dict) and item.get("name") == OPENWA_SESSION_NAME), None)
        if session:
            session_id = session.get("id") or session.get("sessionId")
        else:
            try:
                created = openwa_request("sessions", {"name": OPENWA_SESSION_NAME})
            except HTTPError as error:
                if error.code in (429, 503):
                    raise RetryableDeliveryError("OpenWA service is temporarily unavailable") from error
                raise RuntimeError("OpenWA session creation failed") from error
            except URLError as error:
                raise RetryableDeliveryError("OpenWA service is temporarily unavailable") from error
            session_id = created.get("id") or created.get("sessionId") if isinstance(created, dict) else None
            session = created if isinstance(created, dict) else {}
        if not isinstance(session_id, str) or not session_id:
            raise RetryableDeliveryError("OpenWA did not return a session ID")
        status = str(session.get("status", "")).lower()
        if status not in ("ready", "connected", "running", "starting", "connecting"):
            try:
                openwa_request("sessions/" + quote(session_id, safe="") + "/start", method="POST")
            except HTTPError as error:
                if error.code in (429, 503):
                    raise RetryableDeliveryError("OpenWA session is temporarily unavailable") from error
                raise RuntimeError("OpenWA session could not be started") from error
            except URLError as error:
                raise RetryableDeliveryError("OpenWA service is temporarily unavailable") from error
        _openwa_session_id = session_id
        _openwa_session_started = True
        return session_id


def send_whatsapp(payload, idempotency_key=None):
    phone = payload.get("to")
    text = payload.get("text")
    if not isinstance(phone, str) or not re.fullmatch(r"\+[1-9][0-9]{7,14}", phone):
        raise ValueError("Recipient must be an international phone number")
    if not isinstance(text, str) or not text.strip() or len(text) > 4096:
        raise ValueError("Invalid WhatsApp message")
    session_id = ensure_openwa_session()
    chat_id = phone.lstrip("+") + "@c.us"
    try:
        result = openwa_request(
            "sessions/" + quote(session_id, safe="") + "/messages/send-text",
            {"chatId": chat_id, "text": text},
            extra_headers={"Idempotency-Key": idempotency_key} if idempotency_key else None,
        )
    except HTTPError as error:
        if error.code in (429, 503):
            # OpenWA may have accepted a 503 send; the same idempotency key is forwarded on every retry.
            raise RetryableDeliveryError("OpenWA session is temporarily unavailable") from error
        if error.code == 409:
            try:
                detail = json.loads(error.read(8192))
                message = str(detail.get("message") or detail.get("error") or "").lower() if isinstance(detail, dict) else ""
            except Exception:
                message = ""
            if "session" in message and "not ready" in message:
                raise RetryableDeliveryError("OpenWA session is not ready") from error
            raise RuntimeError("OpenWA returned a send conflict; outcome requires operator review") from error
        if error.code in (401, 403):
            raise RuntimeError("OpenWA API key was rejected") from error
        raise RuntimeError("OpenWA rejected the message") from error
    message_id = result.get("messageId") or result.get("id") if isinstance(result, dict) else None
    if not isinstance(message_id, str) or not message_id:
        raise RuntimeError("OpenWA did not confirm message acceptance")
    return {"accepted": True, "messageId": message_id[:200]}

class RetryableDeliveryError(Exception):
    pass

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
            wa_ready = bool(OPENWA_API_KEY and OPENWA_SESSION_NAME)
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
            key = self.headers.get("Idempotency-Key", "")
            if not re.fullmatch(r"[A-Za-z0-9._:-]{8,200}", key):
                return json_response(self, 400, {"error": "idempotency_key_required"})
            payload_hash = hashlib.sha256((self.path + json.dumps(payload, sort_keys=True, separators=(",", ":"))).encode()).hexdigest()
            with idempotency_db() as database:
                row = database.execute("SELECT payload_hash, state, response_json FROM notification_sends WHERE idempotency_key = ?", (key,)).fetchone()
                if row:
                    if row[0] != payload_hash:
                        return json_response(self, 409, {"error": "idempotency_key_reused"})
                    if row[1] == "sent" and row[2]:
                        return json_response(self, 200, json.loads(row[2]))
                    if row[1] != "retryable":
                        return json_response(self, 409, {"error": "delivery_already_attempted"})
                    database.execute("UPDATE notification_sends SET state='sending' WHERE idempotency_key=?", (key,))
                else:
                    database.execute("INSERT INTO notification_sends (idempotency_key,payload_hash,state,created_at) VALUES (?,?, 'sending', ?)", (key, payload_hash, int(time.time())))
            try:
                result = send_email(payload) if self.path == "/v1/email/send" else send_whatsapp(payload, idempotency_key=key)
            except ValueError as error:
                with idempotency_db() as database:
                    database.execute("UPDATE notification_sends SET state='failed' WHERE idempotency_key=?", (key,))
                return json_response(self, 400, {"error": str(error)})
            except RetryableDeliveryError:
                with idempotency_db() as database:
                    database.execute("UPDATE notification_sends SET state='retryable' WHERE idempotency_key=?", (key,))
                return json_response(self, 503, {"error": "provider_temporarily_unavailable"})
            except smtplib.SMTPAuthenticationError:
                with idempotency_db() as database:
                    database.execute("UPDATE notification_sends SET state='retryable' WHERE idempotency_key=?", (key,))
                return json_response(self, 503, {"error": "provider_temporarily_unavailable"})
            except smtplib.SMTPConnectError:
                with idempotency_db() as database:
                    database.execute("UPDATE notification_sends SET state='retryable' WHERE idempotency_key=?", (key,))
                return json_response(self, 503, {"error": "provider_temporarily_unavailable"})
            except Exception:
                # Unknown provider outcomes are terminal: never blindly retry and duplicate a customer message.
                with idempotency_db() as database:
                    database.execute("UPDATE notification_sends SET state='failed' WHERE idempotency_key=?", (key,))
                return json_response(self, 502, {"error": "delivery_failed"})
            with idempotency_db() as database:
                database.execute("UPDATE notification_sends SET state='sent', response_json=? WHERE idempotency_key=?", (json.dumps(result), key))
            return json_response(self, 200, result)
        except ValueError:
            return json_response(self, 400, {"error": "invalid_request"})
        except Exception:
            return json_response(self, 500, {"error": "notification_service_error"})

def bootstrap_openwa_session():
    delay = 5
    while True:
        try:
            ensure_openwa_session()
            print("notification-bridge: OpenWA session is created or running", flush=True)
            return
        except Exception as error:
            # Session pairing may still be pending; do not log API keys, recipient data or response bodies.
            print("notification-bridge: OpenWA bootstrap deferred (" + type(error).__name__ + ")", flush=True)
            time.sleep(delay)
            delay = min(delay * 2, 300)


if __name__ == "__main__":
    if not TOKEN:
        raise SystemExit("NOTIFICATION_SERVICE_TOKEN is required")
    threading.Thread(target=bootstrap_openwa_session, name="openwa-bootstrap", daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "8090"))), Handler).serve_forever()
