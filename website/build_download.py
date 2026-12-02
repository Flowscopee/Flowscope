"""Copy the packaged Flowscope downloads into website/downloads.

    python packaging/build_app.py      # on Windows, and on a Mac (or let .github/workflows/release.yml do both)
    python website/build_download.py

It copies every packaging/out/Flowscope-*.zip, which are the files index.html links to.
"""
import pathlib
import shutil

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "website" / "downloads"
OUT.mkdir(parents=True, exist_ok=True)
found = sorted((ROOT / "packaging" / "out").glob("Flowscope-*.zip"))
if not found:
    raise SystemExit("No packaged downloads in packaging/out. Run packaging/build_app.py first.")
for z in found:
    shutil.copy2(z, OUT / z.name)
    print(f"Copied {z.name} ({z.stat().st_size / 1e6:.0f} MB)")
