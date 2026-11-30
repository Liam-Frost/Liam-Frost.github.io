"""Write only the direct routes backed by the public emergency snapshot."""
from pathlib import Path
import re

NOT_FOUND = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>404 &ndash; Page not found</title>
<style>
  :root { color-scheme: light dark; }
  body { font: 1rem system-ui, sans-serif; max-width: 36rem; margin: 12vh auto; padding: 0 1.5rem; }
  h1 { font-size: clamp(2rem, 7vw, 3.5rem); }
  nav { display: flex; flex-wrap: wrap; gap: 1rem; }
</style>
</head>
<body>
<main>
<h1>404 &ndash; Page not found</h1>
<p>This page is unavailable in the emergency snapshot.</p>
<nav aria-label="Emergency site">
<a href="/">Home</a>
<a href="/#/portfolio">Photography</a>
<a href="/#/projects">Projects</a>
</nav>
</main>
</body>
</html>
"""


def write_route_pages(root: Path, project_slugs: list[str]) -> None:
    """Use directory indexes for known paths and let the host serve its real 404."""
    if not all(re.fullmatch(r"[A-Za-z0-9_-]{1,160}", slug) for slug in project_slugs):
        raise ValueError("Invalid project slug in emergency snapshot")
    if len(set(project_slugs)) != len(project_slugs):
        raise ValueError("Duplicate project slug in emergency snapshot")
    routes = ["portfolio", "projects", *(f"projects/{slug}" for slug in project_slugs)]

    index = root / "index.html"
    raw = index.read_text(encoding="utf-8")
    if raw.count("<head>") != 1:
        raise ValueError("Unexpected frontend document head")
    html = raw.replace(
        "<head>",
        '<head>\n<base href="/">\n<meta name="robots" content="noindex,nofollow">'
        '<script src="/emergency-data.js"></script>',
        1,
    )
    for route in routes:
        target = root / route / "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("x", encoding="utf-8") as page:
            page.write(html)
    with (root / "404.html").open("x", encoding="utf-8") as page:
        page.write(NOT_FOUND)
    index.write_text(html, encoding="utf-8")

