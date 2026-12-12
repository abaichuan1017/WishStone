import sys
import tempfile
import threading
import unittest
from http.client import HTTPConnection
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app"))
import server
from domain import load_catalog


class VideoStreaming(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.directory = tempfile.TemporaryDirectory()
        cls.movie = Path(cls.directory.name) / "wishstone.mp4"
        cls.content = bytes(range(256)) * 300
        cls.movie.write_bytes(cls.content)
        cls.static = patch.object(server, "STATIC_DIR", cls.movie.parent)
        cls.static.start()

        class QuietHandler(server.WishStoneHandler):
            def log_message(self, *args):
                pass

        cls.http = server.ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
        cls.thread = threading.Thread(target=cls.http.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown()
        cls.http.server_close()
        cls.thread.join()
        cls.static.stop()
        cls.directory.cleanup()

    def fetch(self, byte_range=None):
        conn = HTTPConnection(*self.http.server_address, timeout=5)
        try:
            headers = {"Range": byte_range} if byte_range else {}
            conn.request("GET", "/wishstone.mp4", headers=headers)
            response = conn.getresponse()
            body = response.read()
            self.assertEqual(int(response.getheader("Content-Length")), len(body))
            return response.status, response.headers, body
        finally:
            conn.close()

    def test_complete_movie(self):
        code, headers, body = self.fetch()
        self.assertEqual(code, 200)
        self.assertEqual(headers["Content-Type"], "video/mp4")
        self.assertEqual(headers["Accept-Ranges"], "bytes")
        self.assertEqual(body, self.content)

    def test_seek_and_suffix(self):
        for value, first, last in [("0-1", 0, 1), ("150-220", 150, 220),
                                   ("75000-", 75000, 76799), ("-105", 76695, 76799),
                                   ("76750-88000", 76750, 76799)]:
            with self.subTest(value=value):
                status, headers, body = self.fetch("bytes=" + value)
                self.assertEqual(status, 206)
                self.assertEqual(headers["Content-Range"], f"bytes {first}-{last}/76800")
                self.assertEqual(body, self.content[first:last + 1])

    def test_out_of_range(self):
        for value in ["76800-", "-0", "45-12"]:
            with self.subTest(value=value):
                status, headers, body = self.fetch("bytes=" + value)
                self.assertEqual(status, 416)
                self.assertEqual(headers["Content-Range"], "bytes */76800")
                self.assertEqual(body, b"")

    def test_bundled_video_and_demo_art_exist(self):
        static = Path(server.__file__).parent / "static"
        with (static / "wishstone.mp4").open("rb") as video:
            self.assertEqual(video.read(8)[4:], b"ftyp")
        catalog = load_catalog(static.parents[1] / "examples/venues/liangzhu.json")
        for item in catalog["venues"][0]["souvenirs"]:
            self.assertTrue((static / "objects" / item["artwork"]).is_file())
