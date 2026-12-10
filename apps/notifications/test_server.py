import json
import unittest
from unittest.mock import MagicMock, patch

import server


class NotificationProviderTests(unittest.TestCase):
    def setUp(self):
        self.old_key = server.OPENWA_API_KEY
        server.OPENWA_API_KEY = "test-openwa-key"

    def tearDown(self):
        server.OPENWA_API_KEY = self.old_key

    @patch("server.urlopen")
    def test_openwa_send_uses_documented_easy_api_contract(self, urlopen):
        response = MagicMock()
        response.__enter__.return_value.read.return_value = json.dumps(
            {"success": True, "data": "message-id"}
        ).encode()
        urlopen.return_value = response

        result = server.send_whatsapp(
            {"to": "+919876543210", "text": "Order placed"}
        )

        self.assertTrue(result["accepted"])
        request = urlopen.call_args.args[0]
        self.assertTrue(request.full_url.endswith("/api/messages/sendText"))
        self.assertEqual(request.get_header("X-api-key"), "test-openwa-key")
        self.assertEqual(
            json.loads(request.data),
            {"to": "919876543210@c.us", "content": "Order placed"},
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
