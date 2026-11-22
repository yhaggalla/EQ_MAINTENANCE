"""Builds assets/reference/document-import.json (P08): the explicit, reviewable list of supplied reference files for
AdminCli import-drawings. Drawings come from documents/prompt-pack/reference/drawing-register.json (checksums verified here and
again by the importer); the drawing-set rasters and the cited manuals are listed explicitly. Read-only over the sources."""
import hashlib, json, os, sys
import pypdf

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, "Drawings and manuals")
REG = os.path.join(ROOT, "documents", "prompt-pack", "reference", "drawing-register.json")
COMP = os.path.join(ROOT, "assets", "reference", "qc-component-parameters.json")
OUT = os.path.join(ROOT, "assets", "reference", "document-import.json")

def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""): h.update(b)
    return h.hexdigest()

def pages(p):
    try: return len(pypdf.PdfReader(p).pages)
    except Exception: return None

reg_bytes = open(REG, "rb").read()
reg = json.loads(reg_bytes.decode("utf-8"))
comp = json.load(open(COMP, encoding="utf-8"))
# Drawing numbers: the component register names them by file; the rest are the file stem (title-block number).
by_file = {os.path.basename(v["file"]): k for k, v in comp["sources"].items() if v["kind"] == "sourceDrawing"}
docs = []
for f in reg["files"]:
    rel = "As-bulit drawing/" + f["file"]
    p = os.path.join(SRC, rel)
    actual = sha(p)
    if actual != f["sha256"]: sys.exit("checksum differs from register: " + f["file"])
    stem = os.path.splitext(f["file"])[0]
    number = by_file.get(f["file"])
    if number is None:
        number = None if f["purpose"] in ("index", "scope") else stem.split("（")[0].split(" ")[0]
    docs.append({"path": rel, "kind": "sourceDrawing", "drawingNumber": number, "title": f["title"], "pages": f["pdfPages"],
                 "sha256": f["sha256"], "registerFile": f["file"]})
extras = [
    ("As-bulit drawing/J526A00_002.jpg", "referencePhoto", "J526A00", "General arrangement raster (JPEG)"),
    ("As-bulit drawing/J526A00_002.png", "referencePhoto", "J526A00", "General arrangement raster (PNG)"),
    ("As-bulit drawing/QC JPEG.jpg", "referencePhoto", None, "QC drawing-set raster (JPEG)"),
    ("As-bulit drawing/QC PNG.png", "referencePhoto", None, "QC drawing-set raster (PNG)"),
]
for rel, kind, number, title in extras:
    docs.append({"path": rel, "kind": kind, "drawingNumber": number, "title": title, "pages": None, "sha256": sha(os.path.join(SRC, rel)), "registerFile": None})
for code, v in comp["sources"].items():
    if v["kind"] != "sourceManual": continue
    rel = v["file"].replace("Drawings and manuals/", "", 1)
    p = os.path.join(SRC, rel)
    # The scene manifest cites the Cavotec manual by its own number without the maker prefix.
    aliases = [code.split("-", 1)[1]] if code.startswith("CAVOTEC-") else []
    docs.append({"path": rel, "kind": "sourceManual", "drawingNumber": code, "aliases": aliases, "title": v["title"], "pages": pages(p), "sha256": sha(p), "registerFile": None})
out = {
    "schemaVersion": 1,
    "description": "Explicit list of supplied reference files imported by AdminCli import-drawings into protected storage (P08). Paths are relative to the operator-supplied source folder; nothing outside this list is imported. Thumbs.db, ~$* and other non-source files are never imported.",
    "drawingRegister": {"path": "documents/prompt-pack/reference/drawing-register.json", "sha256": hashlib.sha256(reg_bytes).hexdigest()},
    "familyModelCode": "CICT-J526A-STS",
    "documents": docs,
}
open(OUT, "w", encoding="utf-8", newline="\n").write(json.dumps(out, ensure_ascii=False, indent=2) + "\n")
print(len(docs), "documents;", sum(1 for d in docs if d["kind"] == "sourceDrawing"), "drawings")
