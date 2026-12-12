"""Package the editor as one offline HTML document with local JavaScript modules."""
import base64
from functools import lru_cache
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
IMPORT = re.compile(r"""((?:from |import\()['"])\./([a-z]+\.mjs)(?=['"])""")


@lru_cache(maxsize=None)
def inline(name):
    source = (ROOT / name).read_text(encoding="utf-8")
    return IMPORT.sub(lambda match: match[1] + data_url(match[2]), source)


def data_url(name):
    return "data:text/javascript;base64," + base64.b64encode(inline(name).encode()).decode()


def pack():
    page = (ROOT / "index.html").read_text(encoding="utf-8")
    style = (ROOT / "style.css").read_text(encoding="utf-8")
    page = page.replace('<link rel="stylesheet" href="style.css">', f'<style>{style}</style>')
    page = page.replace('<script type="module" src="editor.mjs"></script>',
                        '<script type="module">' + inline("editor.mjs") + '</script>')
    page = page.replace('<body>', '<body data-offline>')
    page = page.replace('href="../"', 'href="https://yhq777.github.io/proof-of-merge/"')
    assert '<script type="module" src=' not in page and 'rel="stylesheet"' not in page
    assert './' + 'turntable.mjs' not in page and 'data:text/javascript;base64,' in page
    dest = ROOT.parent / 'out' / 'shape-lab.html'
    dest.parent.mkdir(exist_ok=True)
    dest.write_text(page, encoding="utf-8")
    print(dest, dest.stat().st_size, 'bytes')


if __name__ == "__main__":
    pack()
