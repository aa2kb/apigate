"""Only a finished APIGate web application belongs under frontend/."""
from pathlib import Path
import re
import sys

expected = {"index.html", "app.js", "app.css", "config.json", "NOTICES.txt"}
def check(files):
    if set(files) != expected:
        raise SystemExit("Unexpected or missing console file (no source, archives or maps)")
    if files["config.json"].strip() != b'{"apiOrigin":"","clerkPublishableKey":""}':
        raise SystemExit("Non-default runtime configuration")
    pattern = re.compile(rb"sourceMappingURL|sourceURL=|sourcesContent|/Users/amin|apigate\.dev|(?:pk|sk)_(?:live|test)_[a-z0-9_-]{12,}|-----BEGIN [\w ]*PRIVATE KEY|(?:github_pat_|gh[pousr]_)[a-z0-9_]{20,}|/src/components/|\.tsx\b", re.I)
    for name, data in files.items():
        if not data or b"\x00" in data or pattern.search(data):
            raise SystemExit("Unsafe output in " + name)
    if (b'"/app.js"' not in files["index.html"] or b'"/app.css"' not in files["index.html"]
        or b"<!--" in files["index.html"] or b"/*" in files["app.css"]
        or b"/config.json" not in files["app.js"] or len(files["app.js"]) < 100000
        or b"APIGate console" not in files["NOTICES.txt"]):
        raise SystemExit("Incomplete console build")
    print("Compiled console passed: 5 files, no source maps, sourceMappingURL, hosted settings or embedded keys detected")

if __name__ == "__main__":
    root = Path(sys.argv[1])
    if root.is_symlink() or any(p.is_symlink() or not p.is_file() for p in root.iterdir()):
        raise SystemExit("Flat files only")
    check({p.name:p.read_bytes() for p in root.iterdir()})
