"""Stateless template-deck actions. The browser keeps the session and sends what each call needs; files live in
blob storage (deck/blob.py). Entry points: api/deck.py on Vercel, `python3 -m deck.service <action>` in dev."""
import csv
import io
import json
import os
import sys
import tempfile

from . import agent, blob, engine


SUPPORTED_READ_EXTS = (".txt", ".md", ".csv", ".tsv", ".json", ".xlsx", ".docx", ".pptx", ".ppsx", ".pdf")


def _tmp(data, suffix):
    f = tempfile.NamedTemporaryFile(suffix=suffix, delete=False)
    f.write(data)
    f.close()
    return f.name


def to_text(name, raw):
    ext = os.path.splitext(name)[1].lower()
    if ext in (".txt", ".md", ".csv", ".tsv", ".json"):
        return raw.decode("utf-8", "replace")
    path = _tmp(raw, ext)
    try:
        if ext == ".xlsx":
            import openpyxl
            out = []
            for ws in openpyxl.load_workbook(path, data_only=True).worksheets:
                buf = io.StringIO()
                w = csv.writer(buf)
                for row in ws.iter_rows(values_only=True):
                    if any(v is not None for v in row):
                        w.writerow(["" if v is None else v for v in row])
                out.append(f"[sheet {ws.title}]\n{buf.getvalue()}")
            return "\n".join(out)
        if ext == ".docx":
            import docx
            d = docx.Document(path)
            lines = [p.text for p in d.paragraphs if p.text.strip()]
            for t in d.tables:
                lines += [" | ".join(c.text for c in r.cells) for r in t.rows]
            return "\n".join(lines)
        if ext in (".pptx", ".ppsx"):
            return "\n".join(f"[slide {s['n']}] " + " / ".join(x["text"] for x in s["slots"] if x["text"])
                             for s in engine.analyze(path))
        if ext == ".pdf":
            from pypdf import PdfReader
            # page markers: "page 2 of the PDF" is found by read_file, and the router knows how many pages there are
            pages = [p.extract_text() or "" for p in PdfReader(path).pages]
            # a page with no text layer is a scan: read its picture (per page, so mixed PDFs work; blank pages are skipped)
            scanned = [i for i, t in enumerate(pages, 1) if len(t.strip()) < 20 and _has_image(path, i)]
            if scanned:
                for i, t in _ocr_pdf(path, scanned).items():
                    pages[i - 1] = t
            return "\n".join(f"[page {i}]\n{t}" for i, t in enumerate(pages, 1))
        raise ValueError(f"unsupported file type {ext}")
    finally:
        os.unlink(path)


OCR_PAGES = 10
OCR_MAX_TILES = 10


def _page_images(path, n):
    """Non-tiny embedded pictures on page n as (list_of_bytes, omitted_count). Keeps the largest images so
    preceding decorative graphics never crowd out the main scan, while preserving page order."""
    from pypdf import PdfReader
    try:
        imgs = [im.data for im in PdfReader(path).pages[n - 1].images if im.data]
        if not imgs:
            return [], 0
        large = [d for d in imgs if len(d) >= 8_000]
        picked = large or [max(imgs, key=len)]
        if len(picked) <= OCR_MAX_TILES:
            return picked, 0
        top_idx = set(sorted(range(len(picked)), key=lambda i: len(picked[i]), reverse=True)[:OCR_MAX_TILES])
        return [picked[i] for i in range(len(picked)) if i in top_idx], len(picked) - len(top_idx)
    except Exception:
        return [], 0


def _page_image(path, n):
    """Largest embedded picture on page n (bytes, or None for a blank/text page)."""
    imgs, _ = _page_images(path, n)
    return max(imgs, key=len) if imgs else None


def _has_image(path, n):
    imgs, _ = _page_images(path, n)
    return bool(imgs)


def _ocr_tiles(img, max_tiles=OCR_MAX_TILES):
    """Split an ultra-tall or ultra-wide scanned image into legible overlapping tiles instead of shrinking the
    short side to <100 px via thumbnail((1600, 1600)) (prod 2026-12-21, 1:25 vehicle report PDF). Returns
    (tiles, truncated), or (None, False) when the image exceeds the pixel guard."""
    from PIL import Image
    w, h = img.size
    if w <= 0 or h <= 0 or w * h > 40_000_000:
        return None, False
    if max(w, h) <= 2.5 * max(1, min(w, h)):
        img.thumbnail((1600, 1600))
        return [img.convert("RGB")], False
    tile, overlap = 1600, 120
    step = tile - overlap
    rgb = img.convert("RGB")
    if h > w * 2.5:
        tw = min(w, 1400)
        th = max(1, round(h * tw / w))
        if tw < w:
            rgb = rgb.resize((tw, th), Image.Resampling.LANCZOS)
        tiles, y, covered = [], 0, 0
        while y < th and len(tiles) < max_tiles:
            y2 = min(th, y + tile)
            tiles.append(rgb.crop((0, y, tw, y2)))
            covered = y2
            if y2 >= th:
                break
            y += step
        return tiles, covered < th
    th = min(h, 1400)
    tw = max(1, round(w * th / h))
    if th < h:
        rgb = rgb.resize((tw, th), Image.Resampling.LANCZOS)
    tiles, x, covered = [], 0, 0
    while x < tw and len(tiles) < max_tiles:
        x2 = min(tw, x + tile)
        tiles.append(rgb.crop((x, 0, x2, th)))
        covered = x2
        if x2 >= tw:
            break
        x += step
    return tiles, covered < tw


def _ocr_pdf(path, page_numbers):
    """{page n: text} for scanned pages, read from the page picture(s) by a vision model. The first OCR_PAGES pages
    only; a page that fails keeps a note instead of losing the others."""
    import base64
    from concurrent.futures import ThreadPoolExecutor
    from openai import OpenAI
    from PIL import Image
    client = OpenAI(timeout=60, max_retries=1)
    model = os.environ.get("OCR_MODEL", "gpt-5.4-mini")
    prompt = ("Transcribe every piece of text on this scanned page exactly as written, keeping line breaks; write "
              "table rows as cells separated by ' | '. If the image has no readable text or is too blurry to read, "
              "output only [UNREADABLE]. Output only the transcription, nothing else.")

    def ocr_tile(tile):
        try:
            buf = io.BytesIO()
            tile.save(buf, "PNG")
            b64 = base64.b64encode(buf.getvalue()).decode()
            r = client.responses.create(
                model=model,
                input=[{"role": "user", "content": [
                    {"type": "input_text", "text": prompt},
                    {"type": "input_image", "image_url": f"data:image/png;base64,{b64}"},
                ]}],
            )
            txt = (r.output_text or "").strip()
            if not txt or txt.upper() == "[UNREADABLE]":
                return None, "unreadable"
            return txt, "ok"
        except Exception as e:  # noqa: BLE001 - isolate one tile's failure so other tiles survive
            return None, f"error:{type(e).__name__}"

    out = {}
    for k, n in enumerate(page_numbers):
        if k >= OCR_PAGES:
            out[n] = f"[not read: only the first {OCR_PAGES} scanned pages are transcribed]"
            continue
        try:
            tiles = []
            too_large = False
            raws, omitted = _page_images(path, n)
            truncated = omitted > 0
            for raw in raws:
                remaining = OCR_MAX_TILES - len(tiles)
                if remaining <= 0:
                    truncated = True
                    break
                img = Image.open(io.BytesIO(raw))  # lazy: header only until decoded
                got, cut = _ocr_tiles(img, max_tiles=remaining)
                if got is None:
                    too_large = True
                    continue
                tiles.extend(got)
                if cut:
                    truncated = True
            if not tiles:
                out[n] = "[page could not be read: picture too large]" if too_large else "[page could not be read: no image]"
                continue
            if len(tiles) == 1:
                results = [ocr_tile(tiles[0])]
            else:
                with ThreadPoolExecutor(max_workers=min(4, len(tiles))) as pool:
                    results = list(pool.map(ocr_tile, tiles))
            readable = [txt for txt, st in results if st == "ok" and txt]
            missed = [st for _, st in results if st != "ok"]
            if not readable:
                first_err = next((st.split(":", 1)[1] for st in missed if st.startswith("error:")), "")
                out[n] = f"[page could not be read: {first_err}]" if first_err else "[page could not be read: image unreadable or too low resolution]"
            else:
                text = "\n".join(readable)
                if missed:
                    text += "\n[some strips on this page could not be read]"
                if truncated:
                    text += f"\n[truncated: only the first {OCR_MAX_TILES} strips of this page were transcribed]"
                out[n] = text
        except Exception as e:  # noqa: BLE001 - one page's failure is reported in place
            out[n] = f"[page could not be read: {type(e).__name__}]"
    return out


def read(p):
    """{url, name} -> {name, text}: an uploaded content file as text (capped)."""
    if not isinstance(p, dict):
        raise blob.BadRequest("invalid payload")
    name, url = p.get("name"), p.get("url")
    if not isinstance(name, str) or not isinstance(url, str):
        raise blob.BadRequest("name and url must be strings")
    ext = os.path.splitext(name)[1].lower()
    if ext not in SUPPORTED_READ_EXTS:
        raise blob.BadRequest(f"unsupported file type {ext}")
    text = to_text(name, blob.get(url))
    return {"name": name, "text": text[:200000], "chars": len(text)}


def learn(p):
    """{templateUrl} -> what the model learns once about a template."""
    if not isinstance(p, dict) or not isinstance(p.get("templateUrl"), str):
        raise blob.BadRequest("templateUrl must be a string")
    path = _tmp(blob.get(p["templateUrl"]), ".pptx")
    try:
        analysis = engine.analyze(path)
        return {"templateUrl": p["templateUrl"], "analysis": analysis, "profile": agent.profile(analysis, []),
                "chrome": engine.chrome(path)}
    finally:
        os.unlink(path)


def turn(p):
    """{session:{templateUrl, analysis, profile, chrome, docs, history, spec}, message} -> {reply, spec, deckUrl}."""
    s, message = p["session"], p["message"]
    analysis, prof, chrome, docs = s["analysis"], s["profile"], s.get("chrome", []), s.get("docs", [])
    history, spec = s.get("history", []), s.get("spec")
    reply, raw = agent.turn(analysis, prof, docs, history, spec, message, (), chrome)
    source = "\n".join([d["text"] for d in docs] + [h["text"] for h in history if h["role"] == "user"] + [message])
    spec, unsourced, unfilled, sparse = agent.finalize(raw, analysis, prof, source)
    stale = lambda: [c["id"] for c in chrome if spec["chrome"].get(c["id"], c["text"]).strip() == c["text"]]
    if unfilled or sparse or stale():  # one repair pass: leftover sample text reads as filler, a sparse box as a hole
        asks = [f"slide {i} slot {sid} still shows the template's sample text: fill it with a short phrase from the "
                f"material, or remove it if the slide reads well without it" for i, sid in unfilled]
        asks += [f"slide {i} slot {sid} has one line where the template has {k}: give it the template's line structure "
                 f"using facts from the material that belong to that item" for i, sid, k in sparse if k > 0]
        box = {(sl["n"], x["id"]): x.get("lines") for sl in analysis for x in sl["slots"]}
        tpl_of = lambda i: spec["slides"][i - 1]["template"]
        asks += [f"slide {i} slot {sid} is over its box (max {-k} characters, {box.get((tpl_of(i), sid)) or 'few'} "
                 f"lines): shorten it, keeping the most important items, moving a comparison to its neighbouring "
                 f"cell or label if needed" for i, sid, k in sparse if k < 0]
        asks += [f"deck chrome {cid} still shows the template's sample text: replace it with facts from the material "
                 f"(this deck's subject • period, e.g. program • report • year)" for cid in stale()]
        ask = "Fix only these slots and change nothing else: " + "; ".join(asks)
        _, raw = agent.turn(analysis, prof, docs, [], spec, ask, (), chrome)
        spec, unsourced, unfilled, sparse = agent.finalize(raw, analysis, prof, source)
        for i, sid in unfilled:  # still sample text after the repair: blank it, the shape (e.g. a banner) stays
            spec["slides"][i - 1]["fills"][sid] = ""
        for cid in stale():
            spec["chrome"][cid] = ""
    if unsourced:
        reply += f"\n⚠ Not in your material, please check: {', '.join(unsourced)}"
    if not spec["slides"]:
        return {"reply": reply or "No slides produced.", "spec": s.get("spec"), "deckUrl": None}
    tpl = _tmp(blob.get(s["templateUrl"]), ".pptx")
    out = tpl.replace(".pptx", "-deck.pptx")
    try:
        engine.build(tpl, spec, out)
        url = blob.put("deck.pptx", open(out, "rb").read(),
                       "application/vnd.openxmlformats-officedocument.presentationml.presentation")
    finally:
        os.unlink(tpl)
        if os.path.exists(out):
            os.unlink(out)
    return {"reply": reply, "spec": spec, "deckUrl": url}


ACTIONS = {"read": read, "learn": learn, "turn": turn}


def drop(p):
    """{url} -> remove a one-time upload (a deck opened from ChatSlide) once it has been read."""
    if not isinstance(p, dict) or not isinstance(p.get("url"), str):
        raise blob.BadRequest("url must be a string")
    return {"dropped": blob.drop(p["url"])}


ACTIONS["drop"] = drop


def run(action, payload):
    if action not in ACTIONS:
        raise blob.BadRequest(f"unknown action {action}")
    return ACTIONS[action](payload)


if __name__ == "__main__":  # dev: JSON on stdin -> JSON on stdout (the vite dev plugin calls this)
    try:
        print(json.dumps(run(sys.argv[1], json.load(sys.stdin)), ensure_ascii=False))
    except Exception as e:  # surface the real error to the panel
        print(json.dumps({"error": f"{type(e).__name__}: {e}"}, ensure_ascii=False))
