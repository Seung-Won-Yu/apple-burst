"""화면에 쓰는 글자만 추려 글꼴 파일을 다시 만든다.

사용법: python3 tools/build-fonts.py <NotoSansKR-Bold.ttf와 NotoSansKR-Black.ttf가 있는 폴더>
필요한 것: fonttools, brotli (만들 때만 쓰고 게임에는 들어가지 않는다)
"""
import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parent.parent
source = Path(sys.argv[1])
index = (root / "index.html").read_text("utf-8")
# 게임이 실제로 불러오는 파일만 본다. 꺼 둔 온라인 랭킹의 글자는 넣지 않는다.
scripts = re.findall(r'<script defer src="([^"]+)"', index)
text = "\n".join([index] + [(root / name).read_text("utf-8") for name in scripts])
# 주석에만 나오는 글자는 뺀다.
text = re.sub(r"/\*.*?\*/|<!--.*?-->|^\s*//.*?$", "", text, flags=re.S | re.M)
glyphs = sorted(set(chr(c) for c in range(0x20, 0x7F)) | set(re.findall(r"[가-힣×·…–]", text)))
out = root / "assets" / "fonts"
(out / "glyphs.txt").write_text("".join(glyphs) + "\n", "utf-8")

for name, weight in (("Bold", 700), ("Black", 900)):
    font = TTFont(source / f"NotoSansKR-{name}.ttf")
    options = subset.Options(flavor="woff2", layout_features=["kern", "tnum", "ccmp", "locl", "palt"], notdef_outline=True)
    options.name_IDs = ["*"]
    worker = subset.Subsetter(options)
    worker.populate(text="".join(glyphs))
    worker.subset(font)
    font.flavor = "woff2"
    target = out / f"NotoSansKR-{weight}.woff2"
    font.save(target)
    print(target.name, f"{target.stat().st_size / 1024:.1f} KB", len(glyphs), "자")
