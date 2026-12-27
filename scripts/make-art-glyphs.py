# 把開源字型的字形轉成向量路徑，寫入 shared/ui/art-glyphs.json，供 scripts/art-text.mjs 組成插圖上的字。
# 只有要增加新的字時才需要執行，需要 fonttools（請裝在專案外的虛擬環境）：
#   python make-art-glyphs.py <字型.ttf> <要加入的字>
# 目前的字：英數與符號取自 M PLUS Rounded 1c ExtraBold，中文取自 Noto Sans TC Black（兩者皆為 SIL Open Font License）。
# 可變字型請先用 `fonttools varLib.instancer 字型.ttf wght=900` 轉成固定粗細。

import json
import sys
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

OUT = Path(__file__).resolve().parent.parent / "shared/ui/art-glyphs.json"


def main(font_path, chars):
    """讀取字型並把每個字的字寬與路徑（以 1000 為 1 em、y 軸向下、基線在 0）併入 JSON。"""
    font = TTFont(font_path)
    glyphs, cmap, scale = font.getGlyphSet(), font.getBestCmap(), 1000 / font["head"].unitsPerEm
    data = json.loads(OUT.read_text("utf-8")) if OUT.exists() else {}
    for char in chars:
        glyph = glyphs[cmap[ord(char)]]
        pen = SVGPathPen(glyphs, ntos=lambda v: str(round(v)))
        glyph.draw(TransformPen(pen, (scale, 0, 0, -scale, 0, 0)))
        data[char] = [round(glyph.width * scale), pen.getCommands()]
    lines = [f"  {json.dumps(c, ensure_ascii=False)}: {json.dumps(data[c])}" for c in sorted(data)]
    OUT.write_text("{\n" + ",\n".join(lines) + "\n}\n", "utf-8")


main(sys.argv[1], sys.argv[2])
