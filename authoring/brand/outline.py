"""Rebuild the web marks from the two immutable SVGs. See ASSETS.md."""
from hashlib import sha256
from io import BytesIO
from pathlib import Path
import sys
import xml.etree.ElementTree as ET

from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
import uharfbuzz as hb

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / "public/assets/brand"
NS = "http://www.w3.org/2000/svg"
ET.register_namespace("", NS)


def checked(path, digest):
    data = Path(path).read_bytes()
    if sha256(data).hexdigest() != digest:
        raise ValueError(f"Unexpected input: {path}")
    return data


def outline(node, file, digest, index, size, spacing):
    font = TTFont(BytesIO(checked(file, digest)), fontNumber=index)
    font.flavor = None
    stream = BytesIO()
    font.save(stream)
    face = hb.Face(stream.getvalue())
    buf = hb.Buffer()
    buf.add_str(node.text)
    buf.guess_segment_properties()
    hb.shape(hb.Font(face), buf)
    glyphs = font.getGlyphSet()
    pen = SVGPathPen(glyphs, ntos=lambda v: str(round(v, 4)))
    scale = size / face.upem
    x, y = float(node.get("x")), float(node.get("y"))
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        if not info.codepoint:
            raise ValueError(f"Missing glyph in {node.text}")
        transform = (scale, 0, 0, -scale, x + pos.x_offset * scale, y - pos.y_offset * scale)
        glyphs[font.getGlyphName(info.codepoint)].draw(TransformPen(pen, transform))
        x += pos.x_advance * scale + spacing
    return ET.Element("path", transform=node.get("transform"), fill="#102C46", d=pen.getCommands())


def write(svg, name):
    svg.set("role", "img")
    svg.set("aria-label", "云际航空 CLOUDLINE AIR" if "horizontal" in name else "云际")
    ET.indent(svg)
    (OUT / f"cloudline_air_{name}.svg").write_bytes(ET.tostring(svg, encoding="utf-8") + b"\n")


if __name__ == "__main__":
    cn_font, en_font = sys.argv[1:]
    OUT.mkdir(parents=True, exist_ok=True)
    icon = ET.fromstring(checked(HERE / "cloudline_air_icon.svg",
        "0c0deee4a887134f1321f36cd4ef0a0224a0d5873abf1c2f0d64b3c771a97a6f"))
    write(icon, "icon")
    logo = ET.fromstring(checked(HERE / "cloudline_air_horizontal.svg",
        "d74e75ff003d5f02cac26063a333b582bebb6d2021c5ba8d43e4ff25f467b67c"))
    logo.remove(logo.find(f"{{{NS}}}defs"))
    cn, en = logo.findall(f"{{{NS}}}text")
    logo.remove(cn)
    logo.remove(en)
    logo.append(outline(cn, cn_font,
        "faa5f3656a78b2e2d450d27fe8382c778bc2b6bb5ea29c986664a6a435056ceb", 2, 56, 5))
    logo.append(outline(en, en_font,
        "f9a06e79cd3a2a20951c0f0e28f66dd0e6d3fda73911d640a2125c8fcb78f21a", 0, 32, 4.5))
    write(logo, "horizontal")
    for path in logo.iter():
        if "fill" in path.attrib:
            path.set("fill", "#FFFFFF")
    write(logo, "horizontal_white")
