"""Check a practice PDF (dev only).

    python tools/check_pdf.py sheet.pdf              list pages, fonts and text
    python tools/check_pdf.py sheet.pdf --json       the same as JSON (used by the tests)
    python tools/check_pdf.py a.pdf --compare b.pdf  render both and count differing pixels
    python tools/check_pdf.py sheet.pdf --render out_folder
    python tools/check_pdf.py sheet.pdf --detail     every text span and drawing, with colours (JSON)
    python tools/check_pdf.py sheet.pdf --ink        where each page has ink (JSON, points)

Needs PyMuPDF (see tools/requirements-dev.txt).
"""

import json
import pathlib
import sys

import pymupdf


def describe(path):
    doc = pymupdf.open(path)
    fonts = {}
    for page in doc:
        for xref, ext, kind, basefont, name, encoding, *rest in page.get_fonts(full=True):
            if basefont in fonts:
                continue
            program = doc.extract_font(xref)[3] if ext not in ("", "n/a") else b""
            fonts[basefont] = {
                "name": basefont,
                "type": kind,
                "embedded": ext not in ("", "n/a"),
                # Size of the embedded font program. A subset of a few characters is a few KB;
                # the whole KaiTi font would be about 5 MB.
                "bytes": len(program),
            }
    return {
        "pages": doc.page_count,
        "title": doc.metadata.get("title", ""),
        "fonts": sorted(fonts.values(), key=lambda f: f["name"]),
        "text": [page.get_text() for page in doc],
    }


def compare(path_a, path_b, dpi=100):
    a, b = pymupdf.open(path_a), pymupdf.open(path_b)
    if a.page_count != b.page_count:
        return {"same_page_count": False, "pages": []}
    result = []
    for page_a, page_b in zip(a, b):
        pix_a = page_a.get_pixmap(dpi=dpi, colorspace=pymupdf.csGRAY)
        pix_b = page_b.get_pixmap(dpi=dpi, colorspace=pymupdf.csGRAY)
        diff = sum(1 for x, y in zip(pix_a.samples, pix_b.samples) if abs(x - y) > 8)
        result.append(diff)
    return {"same_page_count": True, "differing_pixels_per_page": result}


def hex_colour(value):
    """A PyMuPDF colour (an int, or a tuple of 0-1 floats) as "#rrggbb"; None stays None."""
    if value is None:
        return None
    if isinstance(value, int):
        return f"#{value:06x}"
    if len(value) == 1:
        value = (value[0],) * 3
    return "#" + "".join(f"{round(c * 255):02x}" for c in value[:3])


def detail(path):
    """Every text span (text, box, colour, font, size) and every drawing (box, fill and
    stroke colour) of every page. Boxes are in points from the page's TOP-left corner."""
    pages = []
    for page in pymupdf.open(path):
        spans = []
        for block in page.get_text("dict")["blocks"]:
            for line in block.get("lines", []):
                for span in line["spans"]:
                    spans.append({"text": span["text"], "bbox": list(span["bbox"]), "color": hex_colour(span["color"]),
                                  "font": span["font"], "size": span["size"], "origin": list(span["origin"])})
        drawings = [{"rect": list(d["rect"]), "fill": hex_colour(d.get("fill")), "color": hex_colour(d.get("color")),
                     "width": d.get("width")} for d in page.get_drawings()]
        pages.append({"spans": spans, "drawings": drawings})
    return pages


def ink(path, dpi=300):
    """The box around everything that is not white on each page, in points from the top-left
    (null for an empty page)."""
    dark = bytes(1 if value < 128 else 0 for value in range(256))   # 1 = ink
    boxes = []
    for page in pymupdf.open(path):
        pix = page.get_pixmap(dpi=dpi, colorspace=pymupdf.csGRAY)
        w, h, samples = pix.width, pix.height, pix.samples
        left, top, right, bottom = w, None, -1, None
        for y in range(h):
            row = samples[y * w:(y + 1) * w].translate(dark)
            first = row.find(1)
            if first < 0:
                continue
            top = y if top is None else top
            bottom = y
            left = min(left, first)
            right = max(right, row.rfind(1))
        scale = 72 / dpi
        boxes.append([left * scale, top * scale, (right + 1) * scale, (bottom + 1) * scale] if top is not None else None)
    return boxes


def main(argv):
    if not argv:
        print(__doc__)
        return 1
    path = argv[0]
    if "--compare" in argv:
        print(json.dumps(compare(path, argv[argv.index("--compare") + 1])))
        return 0
    if "--detail" in argv:
        print(json.dumps(detail(path), ensure_ascii=False))
        return 0
    if "--ink" in argv:
        print(json.dumps(ink(path)))
        return 0
    if "--render" in argv:
        out = pathlib.Path(argv[argv.index("--render") + 1])
        out.mkdir(parents=True, exist_ok=True)
        for number, page in enumerate(pymupdf.open(path), start=1):
            page.get_pixmap(dpi=100).save(out / f"page-{number}.png")
        print(f"rendered into {out}")
        return 0
    info = describe(path)
    if "--json" in argv:
        print(json.dumps(info, ensure_ascii=False))
        return 0
    print(f"{path}: {info['pages']} page(s), title {info['title']!r}")
    for font in info["fonts"]:
        state = f"embedded, {font['bytes']:,} bytes" if font["embedded"] else "NOT embedded"
        print(f"  font {font['name']}  ({font['type']}, {state})")
    print("  text on page 1:", " ".join(info["text"][0].split())[:120] if info["text"] else "")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
