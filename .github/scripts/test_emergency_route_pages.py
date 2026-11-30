import tempfile
import unittest
from pathlib import Path

from emergency_route_pages import write_route_pages


class EmergencyRoutePagesTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        (self.root / "index.html").write_text(
            '<!doctype html><html><head><script type="module" src="./assets/app.js">'
            '</script></head><body></body></html>',
            encoding="utf-8",
        )

    def test_indexes_share_the_shell_only_for_known_routes(self):
        write_route_pages(self.root, ["first-project", "another-project"])
        expected = {
            "index.html",
            "404.html",
            "portfolio/index.html",
            "projects/index.html",
            "projects/first-project/index.html",
            "projects/another-project/index.html",
        }
        self.assertEqual(
            {path.relative_to(self.root).as_posix() for path in self.root.rglob("*.html")},
            expected,
        )
        home = (self.root / "index.html").read_text(encoding="utf-8")
        self.assertLess(home.index('<base href="/">'), home.index('src="./assets/app.js"'))
        self.assertIn('src="/emergency-data.js"', home)
        for route in expected - {"404.html"}:
            self.assertEqual((self.root / route).read_text(encoding="utf-8"), home)
        missing = (self.root / "404.html").read_text(encoding="utf-8")
        self.assertIn("<h1>404", missing)
        self.assertIn('href="/#/portfolio"', missing)
        self.assertNotIn("emergency-data.js", missing)

    def test_refuses_unsafe_or_duplicate_route_names(self):
        for slugs in (["../bad"], ["/bad"], ["same", "same"]):
            with self.subTest(slugs=slugs), self.assertRaises(ValueError):
                write_route_pages(self.root, slugs)
        self.assertEqual(len(list(self.root.rglob("*.html"))), 1)

    def test_does_not_overwrite_a_preexisting_route(self):
        target = self.root / "portfolio" / "index.html"
        target.parent.mkdir()
        target.write_text("existing", encoding="utf-8")
        with self.assertRaises(FileExistsError):
            write_route_pages(self.root, [])
        self.assertEqual(target.read_text(encoding="utf-8"), "existing")

