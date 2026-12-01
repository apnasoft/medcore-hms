"""Builds the MedCore HMS implementation report (DOCX) from real project data."""

import json
import subprocess
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING, WD_TAB_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
SHOTS = ROOT / "screenshots"
OUT = DOCS / "MedCore-HMS-Technical-Report.docx"

NAVY = "0A2A5E"
BLUE = "1565C0"
LIGHT_BLUE = "1E88E5"
PALE = "E3F0FC"
PALE_TEXT = "BBDEFB"
BODY = "2D2D2D"
MUTED = "555555"
ALT_ROW = "F5F7FA"
RULE = "D9E2EC"
FONT = "Arial"
MONO = "Courier New"
CONTENT_W = 7.0

P_SUCCESSORS = {
    "w:pBdr": (
        "w:shd", "w:tabs", "w:suppressAutoHyphens", "w:kinsoku", "w:wordWrap",
        "w:overflowPunct", "w:topLinePunct", "w:autoSpaceDE", "w:autoSpaceDN",
        "w:bidi", "w:adjustRightInd", "w:snapToGrid", "w:spacing", "w:ind",
        "w:contextualSpacing", "w:mirrorIndents", "w:suppressOverlap", "w:jc",
        "w:textDirection", "w:textAlignment", "w:textboxTightWrap",
        "w:outlineLvl", "w:divId", "w:cnfStyle", "w:rPr", "w:sectPr",
        "w:pPrChange",
    ),
}


def el(tag, **attrs):
    e = OxmlElement(tag)
    for key, value in attrs.items():
        e.set(qn(key), str(value))
    return e


def put(parent, child, successors):
    parent.insert_element_before(child, *successors)


def put_unique(parent, tag, child, successors):
    for existing in parent.findall(qn(tag)):
        parent.remove(existing)
    parent.insert_element_before(child, *successors)


# ------------------------------------------------------------------ primitives
def table_fixed_width(table, inches=CONTENT_W):
    tblPr = table._tbl.tblPr
    width = el("w:tblW", **{"w:w": int(inches * 1440), "w:type": "dxa"})
    put_unique(tblPr, "w:tblW", width, ("w:jc", "w:tblInd", "w:tblBorders", "w:shd",
                                        "w:tblLayout", "w:tblCellMar", "w:tblLook"))
    layout = el("w:tblLayout", **{"w:type": "fixed"})
    put_unique(tblPr, "w:tblLayout", layout, ("w:tblCellMar", "w:tblLook"))


def table_borders(table, color=RULE, size=4, left=None, none=False):
    tblPr = table._tbl.tblPr
    borders = el("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        if none:
            borders.append(el(f"w:{edge}", **{"w:val": "nil"}))
        elif edge == "left" and left is not None:
            borders.append(el("w:left", **{"w:val": "single", "w:sz": left,
                                           "w:space": 0, "w:color": BLUE}))
        elif edge.startswith("inside"):
            borders.append(el(f"w:{edge}", **{"w:val": "single", "w:sz": size,
                                              "w:space": 0, "w:color": color}))
        else:
            borders.append(el(f"w:{edge}", **{"w:val": "single", "w:sz": size,
                                              "w:space": 0, "w:color": color}))
    put(tblPr, borders, ("w:shd", "w:tblLayout", "w:tblCellMar", "w:tblLook"))


def cell_margins(table, top=80, left=110, bottom=80, right=110):
    tblPr = table._tbl.tblPr
    mar = el("w:tblCellMar")
    for side, value in (("top", top), ("left", left), ("bottom", bottom), ("right", right)):
        mar.append(el(f"w:{side}", **{"w:w": value, "w:type": "dxa"}))
    put(tblPr, mar, ("w:tblLook",))


def cell_shade(cell, fill):
    shd = el("w:shd", **{"w:val": "clear", "w:color": "auto", "w:fill": fill})
    put(cell._tc.get_or_add_tcPr(), shd,
        ("w:noWrap", "w:tcMar", "w:textDirection", "w:tcFitText", "w:vAlign", "w:hideMark"))


def row_props(row, header=False):
    trPr = row._tr.get_or_add_trPr()
    put(trPr, el("w:cantSplit"), ("w:trHeight", "w:tblHeader", "w:jc"))
    if header:
        trPr.append(el("w:tblHeader"))


def run(p, text, size=10, bold=False, italic=False, color=BODY, font=FONT):
    r = p.add_run()
    r.font.name = font
    r.font.size = Pt(size)
    r.font.bold = bold
    r.font.italic = italic
    r.font.color.rgb = RGBColor.from_string(color)
    rPr = r._r.get_or_add_rPr()
    rFonts = rPr.find(qn("w:rFonts"))
    if rFonts is not None:
        rFonts.set(qn("w:eastAsia"), font)
        rFonts.set(qn("w:cs"), font)
    for index, part in enumerate(text.split("\n")):
        if index:
            r.add_break()
        if part:
            r.add_text(part)
    return r


def para_format(p, before=0, after=0, line=1.0, align=None, keep=False):
    pf = p.paragraph_format
    pf.space_before = Pt(before)
    pf.space_after = Pt(after)
    pf.line_spacing = line
    if align is not None:
        p.alignment = align
    pf.keep_with_next = keep


def gap(doc, points=6):
    p = doc.add_paragraph()
    para_format(p, before=0, after=0)
    p.paragraph_format.line_spacing_rule = WD_LINE_SPACING.EXACTLY
    p.paragraph_format.line_spacing = Pt(points)
    run(p, "", size=1)


def section_break(doc):
    p = doc.add_paragraph()
    para_format(p, before=0, after=0)
    p.paragraph_format.line_spacing_rule = WD_LINE_SPACING.EXACTLY
    p.paragraph_format.line_spacing = Pt(1)
    p.paragraph_format.page_break_before = True


def box(doc, fill, border=None, left=None, margins=(110, 150, 110, 150)):
    table = doc.add_table(rows=1, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    table.autofit = False
    table_fixed_width(table)
    table_borders(table, color=border or RULE, size=4, left=left,
                  none=border is None and left is None)
    cell_margins(table, *margins)
    row_props(table.rows[0])
    cell = table.cell(0, 0)
    cell.width = Inches(CONTENT_W)
    cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    cell_shade(cell, fill)
    return table, cell


def banner(doc, text):
    table, cell = box(doc, NAVY, margins=(120, 150, 120, 150))
    p = cell.paragraphs[0]
    para_format(p, before=0, after=0)
    run(p, text, size=14, bold=True, color="FFFFFF")
    gap(doc, 4)


def callout(doc, title, body, fill=PALE, accent=BLUE):
    table, cell = box(doc, fill, border="C9DDF5", left=24, margins=(110, 150, 110, 150))
    p = cell.paragraphs[0]
    para_format(p, before=0, after=0, line=1.15)
    if title:
        run(p, f"{title}  ", size=10, bold=True, color=accent)
    run(p, body, size=10, color=NAVY)


def code_block(doc, text):
    table, cell = box(doc, ALT_ROW, border="DCE5F0", margins=(130, 160, 130, 160))
    for index, line_text in enumerate(text.strip("\n").split("\n")):
        p = cell.paragraphs[0] if index == 0 else cell.add_paragraph()
        para_format(p, before=0, after=0, line=1.05)
        run(p, line_text, size=8.5, color="334155", font=MONO)


def bullets(doc, items, size=10.5):
    for item in items:
        p = doc.add_paragraph(style="List Bullet")
        pf = p.paragraph_format
        pf.left_indent = Inches(0.26)
        pf.first_line_indent = Inches(-0.18)
        para_format(p, before=1, after=1, line=1.12)
        run(p, item, size=size, color="3F3F3F")


def body_text(doc, text, size=10.5, after=6):
    p = doc.add_paragraph()
    para_format(p, before=0, after=after, line=1.18)
    run(p, text, size=size, color=BODY)
    return p


def heading(doc, text, level):
    p = doc.add_paragraph(style=f"Heading {level}")
    run(p, text, size={1: 15, 2: 12.5, 3: 10.5}[level], bold=True,
        color={1: NAVY, 2: BLUE, 3: LIGHT_BLUE}[level])


def data_table(doc, headers, rows, widths, header_fill=NAVY, font_size=9,
               align_right=(), bold_first=False):
    table = doc.add_table(rows=len(rows) + 1, cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    table.autofit = False
    table_fixed_width(table)
    table_borders(table, color=RULE, size=4)
    cell_margins(table, top=65, left=100, bottom=65, right=100)
    total = sum(widths)
    scaled = [w / total * CONTENT_W for w in widths]
    for column, width in enumerate(scaled):
        table.columns[column].width = Inches(width)

    for column, text in enumerate(headers):
        cell = table.cell(0, column)
        cell.width = Inches(scaled[column])
        cell_shade(cell, header_fill)
        row_props(table.rows[0], header=True)
        p = cell.paragraphs[0]
        para_format(p, before=0, after=0)
        run(p, text, size=font_size, bold=True, color="FFFFFF")

    for index, row in enumerate(rows, start=1):
        row_props(table.rows[index])
        fill = "FFFFFF" if index % 2 else ALT_ROW
        for column, text in enumerate(row):
            cell = table.cell(index, column)
            cell.width = Inches(scaled[column])
            cell_shade(cell, fill)
            cell.vertical_alignment = WD_ALIGN_VERTICAL.TOP
            p = cell.paragraphs[0]
            para_format(p, before=0, after=0, line=1.1,
                        align=WD_ALIGN_PARAGRAPH.RIGHT if column in align_right else None)
            run(p, str(text), size=font_size, color=NAVY if column == 0 else BODY,
                bold=bold_first and column == 0)
    gap(doc, 7)
    return table


def image_with_caption(doc, filename, caption):
    path = SHOTS / filename
    p = doc.add_paragraph()
    para_format(p, before=0, after=2, keep=True)
    p.add_run().add_picture(str(path), width=Inches(5.6))
    cap = doc.add_paragraph()
    para_format(cap, before=0, after=10, align=WD_ALIGN_PARAGRAPH.CENTER)
    run(cap, caption, size=8.5, italic=True, color=MUTED)


# --------------------------------------------------------------------- document
def setup(doc, label="Technical Report", note="Implementation of the PRD"):
    section = doc.sections[0]
    section.page_width = Inches(8.5)
    section.page_height = Inches(11)
    section.top_margin = Inches(0.75)
    section.bottom_margin = Inches(0.7)
    section.left_margin = Inches(0.75)
    section.right_margin = Inches(0.75)
    section.header_distance = Inches(0.42)
    section.footer_distance = Inches(0.35)

    normal = doc.styles["Normal"]
    normal.font.name = FONT
    normal.font.size = Pt(10.5)
    normal.font.color.rgb = RGBColor.from_string(BODY)
    pf = normal.paragraph_format
    pf.space_before = Pt(0)
    pf.space_after = Pt(6)
    pf.line_spacing = 1.15

    for name, spec in {
        "Heading 1": dict(size=15, color=NAVY, before=14, after=7),
        "Heading 2": dict(size=12.5, color=BLUE, before=12, after=4),
        "Heading 3": dict(size=10.5, color=LIGHT_BLUE, before=10, after=3),
    }.items():
        style = doc.styles[name]
        style.font.name = FONT
        style.font.size = Pt(spec["size"])
        style.font.bold = True
        style.font.italic = False
        style.font.color.rgb = RGBColor.from_string(spec["color"])
        rPr = style.element.get_or_add_rPr()
        rFonts = rPr.find(qn("w:rFonts"))
        if rFonts is not None:
            for attr in ("w:ascii", "w:hAnsi", "w:eastAsia", "w:cs"):
                rFonts.set(qn(attr), FONT)
        style.paragraph_format.space_before = Pt(spec["before"])
        style.paragraph_format.space_after = Pt(spec["after"])
        style.paragraph_format.keep_with_next = True
        style.paragraph_format.line_spacing = 1.0

    for style_name in ("Header", "Footer"):
        try:
            doc.styles[style_name].paragraph_format.tab_stops.clear_all()
        except KeyError:
            pass

    header = section.header
    header.is_linked_to_previous = False
    hp = header.paragraphs[0]
    hp.text = ""
    para_format(hp, before=0, after=0)
    run(hp, "MedCore HMS", size=9, bold=True, color=NAVY)
    run(hp, f"   —   {label}", size=9, bold=True, color=NAVY)
    run(hp, f"      |      {note}", size=9, color=MUTED)
    pPr = hp._p.get_or_add_pPr()
    pBdr = el("w:pBdr")
    pBdr.append(el("w:bottom", **{"w:val": "single", "w:sz": 6, "w:space": 4, "w:color": LIGHT_BLUE}))
    put(pPr, pBdr, P_SUCCESSORS["w:pBdr"])

    footer = section.footer
    footer.is_linked_to_previous = False
    fp = footer.paragraphs[0]
    fp.text = ""
    para_format(fp, before=0, after=0)
    fp.paragraph_format.tab_stops.add_tab_stop(Inches(CONTENT_W), WD_TAB_ALIGNMENT.RIGHT)
    pPr = fp._p.get_or_add_pPr()
    pBdr = el("w:pBdr")
    pBdr.append(el("w:top", **{"w:val": "single", "w:sz": 6, "w:space": 6, "w:color": "C7DCF5"}))
    put(pPr, pBdr, P_SUCCESSORS["w:pBdr"])
    run(fp, f"MedCore HMS   —   {label}   v1.0", size=8.5, color="7A7A7A")
    run(fp, "\tPage ", size=8.5, color="7A7A7A")
    field = el("w:fldSimple", **{"w:instr": " PAGE "})
    r = OxmlElement("w:r")
    rPr = OxmlElement("w:rPr")
    rPr.append(el("w:rFonts", **{"w:ascii": FONT, "w:hAnsi": FONT}))
    rPr.append(el("w:color", **{"w:val": "7A7A7A"}))
    rPr.append(el("w:sz", **{"w:val": 17}))
    r.append(rPr)
    t = OxmlElement("w:t")
    t.text = "1"
    r.append(t)
    field.append(r)
    fp._p.append(field)
    run(fp, " of ", size=8.5, color="7A7A7A")
    field = el("w:fldSimple", **{"w:instr": " NUMPAGES "})
    r = OxmlElement("w:r")
    rPr = OxmlElement("w:rPr")
    rPr.append(el("w:rFonts", **{"w:ascii": FONT, "w:hAnsi": FONT}))
    rPr.append(el("w:color", **{"w:val": "7A7A7A"}))
    rPr.append(el("w:sz", **{"w:val": 17}))
    r.append(rPr)
    t = OxmlElement("w:t")
    t.text = "20"
    r.append(t)
    field.append(r)
    fp._p.append(field)


def cover(doc, eyebrow="TECHNICAL PROJECT REPORT", subtitle="Hospital Management Platform — Implementation Report", strip=None):
    table = doc.add_table(rows=1, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    table.autofit = False
    table_fixed_width(table)
    table_borders(table, none=True)
    cell_margins(table, top=420, left=340, bottom=420, right=340)
    cell = table.cell(0, 0)
    cell.width = Inches(CONTENT_W)
    cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    cell_shade(cell, NAVY)

    p = cell.paragraphs[0]
    para_format(p, before=0, after=10, align=WD_ALIGN_PARAGRAPH.CENTER)
    r = run(p, eyebrow, size=10, bold=True, color=PALE_TEXT)
    r._r.get_or_add_rPr().insert_element_before(
        el("w:spacing", **{"w:val": 60}),
        "w:w", "w:kern", "w:position", "w:sz", "w:szCs", "w:highlight", "w:u",
        "w:effect", "w:bdr", "w:shd", "w:fitText", "w:vertAlign", "w:rtl", "w:cs",
        "w:em", "w:lang", "w:eastAsianLayout", "w:specVanish", "w:oMath",
    )

    p = cell.add_paragraph()
    para_format(p, before=0, after=4, align=WD_ALIGN_PARAGRAPH.CENTER)
    run(p, "MedCore HMS", size=34, bold=True, color="FFFFFF")

    p = cell.add_paragraph()
    para_format(p, before=0, after=24, align=WD_ALIGN_PARAGRAPH.CENTER)
    run(p, subtitle, size=14, color=PALE_TEXT)

    p = cell.add_paragraph()
    para_format(p, before=0, after=20, align=WD_ALIGN_PARAGRAPH.CENTER)
    p.paragraph_format.left_indent = Inches(1.6)
    p.paragraph_format.right_indent = Inches(1.6)
    pPr = p._p.get_or_add_pPr()
    pBdr = el("w:pBdr")
    pBdr.append(el("w:bottom", **{"w:val": "single", "w:sz": 6, "w:space": 1, "w:color": "3F6FB5"}))
    put(pPr, pBdr, P_SUCCESSORS["w:pBdr"])
    run(p, "", size=1)

    for text, size in (
        ("Version 1.0  |  Solo Developer Project", 11),
        ("Full Stack Development Project", 10),
        ("Academic Year 2024 – 2025", 10),
    ):
        p = cell.add_paragraph()
        para_format(p, before=0, after=2, align=WD_ALIGN_PARAGRAPH.CENTER)
        run(p, text, size=size, color=PALE_TEXT)

    gap(doc, 26)

    strip = strip or [
        ("Scope", "Full-stack web application"),
        ("Stack", "Next.js 15 · Prisma · SQLite"),
        ("Tests", "21 of 21 passing"),
        ("Deployed", "Vercel · bom1"),
    ]
    table = doc.add_table(rows=1, cols=4)
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    table.autofit = False
    table_fixed_width(table)
    table_borders(table, color="D3E4F8", size=4)
    cell_margins(table, top=110, left=80, bottom=110, right=80)
    row_props(table.rows[0])
    for index, (label, value) in enumerate(strip):
        cell = table.cell(0, index)
        cell.width = Inches(CONTENT_W / 4)
        cell_shade(cell, PALE)
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        p = cell.paragraphs[0]
        para_format(p, before=1, after=1, align=WD_ALIGN_PARAGRAPH.CENTER)
        run(p, label, size=9, bold=True, color=NAVY)
        p = cell.add_paragraph()
        para_format(p, before=1, after=1, align=WD_ALIGN_PARAGRAPH.CENTER)
        run(p, value, size=9.5, color="1565C0")


def section_page(doc, number, title, subtitle=None):
    section_break(doc)
    banner(doc, f"{number}  {title}")
    if subtitle:
        p = doc.add_paragraph()
        para_format(p, before=2, after=10)
        run(p, subtitle, size=10, italic=True, color=MUTED)
    else:
        gap(doc, 6)
