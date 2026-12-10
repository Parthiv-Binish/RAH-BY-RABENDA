import json
import unittest
from io import BytesIO
from urllib.error import HTTPError
from unittest.mock import MagicMock, patch

import server


class NotificationProviderTests(unittest.TestCase):
    def setUp(self):
        self.old_key = server.OPENWA_API_KEY
        self.old_session_id = server._openwa_session_id
        self.old_session_started = server._openwa_session_started
        server.OPENWA_API_KEY = "test-openwa-key"
        server._openwa_session_id = None
        server._openwa_session_started = False

    def tearDown(self):
        server.OPENWA_API_KEY = self.old_key
        server._openwa_session_id = self.old_session_id
        server._openwa_session_started = self.old_session_started

    @patch("server.ensure_openwa_session", return_value="session-uuid")
    @patch("server.urlopen")
    def test_openwa_send_uses_rmyndharis_session_api(self, urlopen, ensure_session):
        response = MagicMock()
        response.__enter__.return_value.read.return_value = json.dumps(
            {"messageId": "message-id", "timestamp": 1719400000}
        ).encode()
        urlopen.return_value = response

        result = server.send_whatsapp(
            {"to": "+919876543210", "text": "Order placed"},
            idempotency_key="wa-test-1234",
        )

        self.assertTrue(result["accepted"])
        self.assertEqual(result["messageId"], "message-id")
        ensure_session.assert_called_once()
        request = urlopen.call_args.args[0]
        self.assertTrue(
            request.full_url.endswith(
                "/api/sessions/session-uuid/messages/send-text"
            )
        )
        self.assertEqual(request.get_header("X-api-key"), "test-openwa-key")
        self.assertEqual(request.get_header("Idempotency-key"), "wa-test-1234")
        self.assertEqual(
            json.loads(request.data),
            {"chatId": "919876543210@c.us", "text": "Order placed"},
        )

    @patch("server.urlopen")
    def test_openwa_session_is_created_and_started_once(self, urlopen):
        responses = []
        for payload in (
            [],
            {"id": "session-uuid", "name": "rah-by-rabenda", "status": "STOPPED"},
            {"id": "session-uuid", "status": "STARTING"},
        ):
            response = MagicMock()
            response.__enter__.return_value.read.return_value = json.dumps(payload).encode()
            responses.append(response)
        urlopen.side_effect = responses

        session_id = server.ensure_openwa_session()

        self.assertEqual(session_id, "session-uuid")
        self.assertEqual(urlopen.call_count, 3)
        self.assertTrue(urlopen.call_args_list[0].args[0].full_url.endswith("/api/sessions?limit=100&offset=0"))
        self.assertTrue(urlopen.call_args_list[1].args[0].full_url.endswith("/api/sessions"))
        self.assertTrue(urlopen.call_args_list[2].args[0].full_url.endswith("/api/sessions/session-uuid/start"))
        self.assertEqual(json.loads(urlopen.call_args_list[1].args[0].data), {"name": "rah-by-rabenda"})

    @patch("server.ensure_openwa_session", return_value="session-uuid")
    @patch("server.urlopen")
    def test_openwa_session_not_ready_conflict_is_retryable(self, urlopen, ensure_session):
        urlopen.side_effect = HTTPError(
            "https://openwa.invalid/send", 409, "Conflict", {},
            BytesIO(json.dumps({"message": "Session not ready"}).encode()),
        )
        with self.assertRaises(server.RetryableDeliveryError):
            server.send_whatsapp(
                {"to": "+919876543210", "text": "Order placed"},
                idempotency_key="wa-test-1234",
            )

    @patch("server.ensure_openwa_session", return_value="session-uuid")
    @patch("server.urlopen")
    def test_openwa_unknown_conflict_is_not_retried(self, urlopen, ensure_session):
        urlopen.side_effect = HTTPError(
            "https://openwa.invalid/send", 409, "Conflict", {},
            BytesIO(json.dumps({"message": "Idempotent send outcome unknown"}).encode()),
        )
        with self.assertRaises(RuntimeError):
            server.send_whatsapp(
                {"to": "+919876543210", "text": "Order placed"},
                idempotency_key="wa-test-1234",
            )

    def test_openwa_rejects_local_or_malformed_numbers(self):
        with self.assertRaises(ValueError):
            server.send_whatsapp({"to": "9876543210", "text": "Hello"})
        with self.assertRaises(ValueError):
            server.send_whatsapp({"to": "+91 9876543210", "text": "Hello"})

    def test_openwa_rejects_empty_or_oversized_messages(self):
        with self.assertRaises(ValueError):
            server.send_whatsapp({"to": "+919876543210", "text": " "})
        with self.assertRaises(ValueError):
            server.send_whatsapp({"to": "+919876543210", "text": "x" * 4097})

    @patch("server.smtplib.SMTP")
    def test_gmail_smtp_uses_starttls_and_app_password(self, smtp_factory):
        old = (server.SMTP_USER, server.SMTP_PASSWORD, server.MAIL_FROM)
        server.SMTP_USER, server.SMTP_PASSWORD, server.MAIL_FROM = (
            "shop@gmail.com", "app-password", "shop@gmail.com"
        )
        try:
            client = smtp_factory.return_value.__enter__.return_value
            result = server.send_email(
                {"to": "customer@example.com", "subject": "Order placed", "text": "Thanks"}
            )
            self.assertTrue(result["accepted"])
            client.starttls.assert_called_once()
            client.login.assert_called_once_with("shop@gmail.com", "app-password")
            client.send_message.assert_called_once()
        finally:
            server.SMTP_USER, server.SMTP_PASSWORD, server.MAIL_FROM = old

    def test_email_rejects_invalid_recipient(self):
        old = (server.SMTP_USER, server.SMTP_PASSWORD, server.MAIL_FROM)
        server.SMTP_USER, server.SMTP_PASSWORD, server.MAIL_FROM = (
            "shop@gmail.com", "app-password", "shop@gmail.com"
        )
        try:
            with self.assertRaises(ValueError):
                server.send_email(
                    {"to": "not-an-email", "subject": "Test", "text": "Body"}
                )
        finally:
            server.SMTP_USER, server.SMTP_PASSWORD, server.MAIL_FROM = old


if __name__ == "__main__":
    unittest.main()
