"""Pack the WebGL viewer and its GLB as a standalone HTML file."""
from base64 import b64encode
from pathlib import Path

root = Path(__file__).resolve().parent
template = (root / "index.html").read_text()
marker = "const embedded = '';"
assert template.count(marker) == 1
encoded = b64encode((root / "out/proof-of-merge.glb").read_bytes()).decode("ascii")
dest = root / "out/proof-of-merge.html"
dest.write_text(template.replace(marker, f"const embedded = '{encoded}';"))
print(dest)
