import zipfile
from xml.etree import ElementTree as ET

from pptx import Presentation
from pptx.oxml.ns import qn

from deck import engine


def _make_template(tmp_path):
    tpl = tmp_path / "template.pptx"
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    title_box = slide.shapes.add_textbox(0, 0, 4000000, 1000000)
    title_box.text_frame.text = "Placeholder Title"
    body_box = slide.shapes.add_textbox(0, 1200000, 4000000, 2000000)
    body_box.text_frame.text = "Placeholder Body"
    prs.save(tpl)
    return tpl, str(title_box.shape_id), str(body_box.shape_id)


def _ea_typefaces(xml_bytes):
    root = ET.fromstring(xml_bytes)
    return [el.get("typeface") for el in root.iter(qn("a:ea"))]


def _first_slide_xml(pptx_path):
    with zipfile.ZipFile(pptx_path) as zf:
        slide_name = next(
            n for n in sorted(zf.namelist()) if n.startswith("ppt/slides/slide") and n.endswith(".xml")
        )
        return zf.read(slide_name)


def test_build_uses_yu_gothic_for_japanese_deck_including_kanji_only_slot(tmp_path):
    tpl, title_id, body_id = _make_template(tmp_path)
    out = tmp_path / "jp.pptx"

    engine.build(
        str(tpl),
        {
            "slides": [
                {
                    "template": 1,
                    "fills": {
                        title_id: "市場分析",  # Kanji-only title in a Japanese deck
                        body_id: "日本のAI導入が加速しています",
                    },
                }
            ]
        },
        str(out),
    )

    slide_xml = _first_slide_xml(out)

    ea_faces = _ea_typefaces(slide_xml)
    assert ea_faces == ["Yu Gothic", "Yu Gothic"]


def test_build_keeps_microsoft_yahei_for_chinese_deck(tmp_path):
    tpl, title_id, body_id = _make_template(tmp_path)
    out = tmp_path / "cn.pptx"

    engine.build(
        str(tpl),
        {
            "slides": [
                {
                    "template": 1,
                    "fills": {
                        title_id: "市场分析",
                        body_id: "中国人工智能市场持续增长",
                    },
                }
            ]
        },
        str(out),
    )

    slide_xml = _first_slide_xml(out)

    ea_faces = _ea_typefaces(slide_xml)
    assert ea_faces == ["Microsoft YaHei", "Microsoft YaHei"]


def test_build_ignores_middle_dot_in_chinese_and_handles_halfwidth_katakana(tmp_path):
    tpl, title_id, body_id = _make_template(tmp_path)
    cn_dot = tmp_path / "cn-dot.pptx"
    engine.build(
        str(tpl),
        {
            "slides": [
                {
                    "template": 1,
                    "fills": {
                        title_id: "史蒂夫・乔布斯",
                        body_id: "产品・技术・运营",
                    },
                }
            ]
        },
        str(cn_dot),
    )
    assert _ea_typefaces(_first_slide_xml(cn_dot)) == ["Microsoft YaHei", "Microsoft YaHei"]

    hw_jp = tmp_path / "hw-jp.pptx"
    engine.build(
        str(tpl),
        {
            "slides": [
                {
                    "template": 1,
                    "fills": {
                        title_id: "API ﾃｽﾄ",
                        body_id: "Latin only",
                    },
                }
            ]
        },
        str(hw_jp),
    )
    assert _ea_typefaces(_first_slide_xml(hw_jp)) == ["Yu Gothic"]


def test_preview_copy_ignores_unused_japanese_layout_placeholder_for_chinese_deck(tmp_path):
    tpl = tmp_path / "jp-tpl.pptx"
    prs = Presentation()
    # Add Japanese placeholder text onto both slide master and unused slide layout
    prs.slide_masters[0].placeholders[0].text = "マスター タイトルの書式設定"
    unused_layout = prs.slide_layouts[0]
    unused_layout.placeholders[0].text = "タイトルを入力"
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    tb = slide.shapes.add_textbox(0, 0, 4000000, 1000000)
    tb.text_frame.text = "Placeholder"
    sid = str(tb.shape_id)
    prs.save(tpl)

    cn_out = tmp_path / "cn-from-jp-tpl.pptx"
    engine.build(
        str(tpl),
        {"slides": [{"template": 1, "fills": {sid: "中国市场分析"}}]},
        str(cn_out),
    )
    preview_dir = tmp_path / "preview-cn"
    preview_dir.mkdir()
    preview_path = engine._preview_copy(str(cn_out), str(preview_dir))
    assert _ea_typefaces(_first_slide_xml(preview_path)) == ["Microsoft YaHei"]


def test_build_leaves_latin_only_deck_without_ea_override(tmp_path):
    tpl, title_id, body_id = _make_template(tmp_path)
    out = tmp_path / "en.pptx"

    engine.build(
        str(tpl),
        {
            "slides": [
                {
                    "template": 1,
                    "fills": {
                        title_id: "Market Overview",
                        body_id: "Enterprise adoption grew 42% YoY.",
                    },
                }
            ]
        },
        str(out),
    )

    slide_xml = _first_slide_xml(out)

    assert _ea_typefaces(slide_xml) == []


def test_preview_copy_and_substitutes_preserve_japanese_font(tmp_path):
    tpl, title_id, body_id = _make_template(tmp_path)
    out = tmp_path / "jp.pptx"
    engine.build(
        str(tpl),
        {
            "slides": [
                {
                    "template": 1,
                    "fills": {title_id: "市場分析", body_id: "日本のトレンド"},
                }
            ]
        },
        str(out),
    )

    preview_dir = tmp_path / "preview"
    preview_dir.mkdir()
    preview_path = engine._preview_copy(str(out), str(preview_dir))

    slide_xml = _first_slide_xml(preview_path)

    assert _ea_typefaces(slide_xml) == ["Yu Gothic", "Yu Gothic"]
    subs = engine._preview_substitutes(preview_path)
    assert subs.get("Yu Gothic") == engine.PREVIEW_JP_FONT
    assert subs.get("Microsoft YaHei") == engine.PREVIEW_CJK_FONT
