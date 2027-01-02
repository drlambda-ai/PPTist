"""Regression tests for deck.blob local-path containment and api.deck error handling."""
import io
import json
import os
import tempfile
import unittest
from unittest import mock

from api import deck as deck_api
from deck import blob


class BlobSecurityTests(unittest.TestCase):
    def test_get_rejects_local_prefix_when_token_is_set(self):
        with mock.patch.object(blob, "TOKEN", "vercel_blob_rw_test"):
            for url in (
                "/blob//etc/passwd",
                "/blob//proc/self/environ",
                "/blob//var/task/.env",
                "/blob/decks/abc/file.txt",
            ):
                with self.assertRaises(blob.BadRequest, msg=url):
                    blob.get(url)

    def test_get_rejects_local_prefix_on_vercel_even_without_token(self):
        with mock.patch.object(blob, "TOKEN", ""), mock.patch.dict(os.environ, {"VERCEL": "1"}):
            with self.assertRaises(blob.BadRequest):
                blob.get("/blob/decks/abc/file.txt")

    def test_get_blocks_absolute_and_traversal_paths_in_dev(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            outside = os.path.join(tmpdir, "outside.txt")
            with open(outside, "wb") as f:
                f.write(b"secret")
            local_dir = os.path.join(tmpdir, "local")
            os.makedirs(local_dir)
            symlink_path = os.path.join(local_dir, "link.txt")
            os.symlink(outside, symlink_path)

            with mock.patch.object(blob, "TOKEN", ""), mock.patch.object(blob, "LOCAL", local_dir), mock.patch.dict(
                os.environ, {}, clear=False
            ):
                os.environ.pop("VERCEL", None)
                for bad_url in (
                    "/blob/",
                    "/blob//etc/hostname",
                    f"/blob/{outside}",
                    "/blob/../outside.txt",
                    "/blob/sub/../../outside.txt",
                    "/blob/..\\outside.txt",
                    "/blob/link.txt",
                    "/blob/.",
                ):
                    with self.assertRaises(blob.BadRequest, msg=bad_url):
                        blob.get(bad_url)

                stored = blob.put("hello.txt", b"world")
                self.assertTrue(stored.startswith(blob.LOCAL_PREFIX))
                self.assertEqual(blob.get(stored), b"world")

    def test_get_and_drop_require_https_blob_storage_url(self):
        with mock.patch.object(blob, "TOKEN", "vercel_blob_rw_test"):
            for bad_url in (
                "http://abc.public.blob.vercel-storage.com/deck/a.txt",
                "file://abc.public.blob.vercel-storage.com/etc/passwd",
                "https://user:pass@abc.public.blob.vercel-storage.com/deck/a.txt",
                "https://abc.public.blob.vercel-storage.com:8443/deck/a.txt",
                "https://abc.public.blob.vercel-storage.com:99999/deck/a.txt",
                "https://abc.public.blob.vercel-storage.com:notaport/deck/a.txt",
                "https://example.com/deck/a.txt",
                None,
                123,
            ):
                with self.assertRaises(blob.BadRequest, msg=str(bad_url)):
                    blob.get(bad_url)
                self.assertFalse(blob.drop(bad_url))
            self.assertFalse(blob.drop("https://abc.public.blob.vercel-storage.com/other?x=/deck/"))

    def test_put_rejects_bad_filename(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with mock.patch.object(blob, "TOKEN", ""), mock.patch.object(blob, "LOCAL", tmpdir):
                for bad_name in ("", ".", "..", "/", None, 123):
                    with self.assertRaises(blob.BadRequest, msg=str(bad_name)):
                        blob.put(bad_name, b"x")


class DeckApiHandlerTests(unittest.TestCase):
    def _invoke(self, raw_body: bytes):
        h = deck_api.handler.__new__(deck_api.handler)
        h.headers = {"Content-Length": str(len(raw_body))}
        h.rfile = io.BytesIO(raw_body)
        h.wfile = io.BytesIO()
        status_holder = {}

        def send_response(code, message=None):
            status_holder["code"] = code

        h.send_response = send_response
        h.send_header = lambda k, v: None
        h.end_headers = lambda: None
        h.do_POST()
        return status_holder["code"], json.loads(h.wfile.getvalue().decode("utf-8"))

    def test_invalid_blob_url_returns_400(self):
        with mock.patch.object(blob, "TOKEN", "vercel_blob_rw_test"):
            code, body = self._invoke(
                json.dumps({"action": "read", "name": "x.txt", "url": "/blob//etc/passwd"}).encode()
            )
        self.assertEqual(code, 400)
        self.assertIn("storage", body["error"])

    def test_non_object_body_returns_400(self):
        code, _ = self._invoke(b"[]")
        self.assertEqual(code, 400)

    def test_unexpected_exception_does_not_leak_paths(self):
        for err in (FileNotFoundError("/var/task/.env"), ValueError("internal parser failure"), KeyError("secret_key")):
            with mock.patch.object(deck_api.service, "run", side_effect=err):
                code, body = self._invoke(json.dumps({"action": "read", "name": "a.txt", "url": "x"}).encode())
            self.assertEqual(code, 500)
            self.assertEqual(body, {"error": "Internal server error"})

    def test_oversized_content_length_returns_413(self):
        h = deck_api.handler.__new__(deck_api.handler)
        h.headers = {"Content-Length": str(deck_api.MAX_BODY_BYTES + 1)}
        h.rfile = io.BytesIO(b"")
        h.wfile = io.BytesIO()
        status_holder = {}
        h.send_response = lambda code, message=None: status_holder.__setitem__("code", code)
        h.send_header = lambda k, v: None
        h.end_headers = lambda: None
        h.do_POST()
        self.assertEqual(status_holder["code"], 413)


if __name__ == "__main__":
    unittest.main()
