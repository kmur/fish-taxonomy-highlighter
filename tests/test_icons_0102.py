import json
from pathlib import Path
import struct
import unittest
import zlib

ROOT = Path(__file__).resolve().parents[1]


class IconTests(unittest.TestCase):
    def test_manifest_icons_and_dimensions(self):
        m = json.loads((ROOT / "manifest.json").read_text())
        for icon_map in (m["icons"], m["action"]["default_icon"]):
            self.assertEqual(set(icon_map), {"16", "32", "48", "128"})
            for size, path in icon_map.items():
                raw = (ROOT / path).read_bytes()
                self.assertEqual(raw[:8], b"\x89PNG\r\n\x1a\n")
                self.assertEqual(raw[12:16], b"IHDR")
                width, height, depth, color = struct.unpack(">IIBB", raw[16:26])
                self.assertEqual((width, height, depth, color), (int(size), int(size), 8, 6))

    def test_extreme_corner_pixels_are_fully_transparent(self):
        # Test alpha without third-party Python dependencies. Reconstruct PNG
        # filtered rows (RGBA, 8 bits/channel, noninterlaced).
        for size in (16, 32, 48, 128):
            raw = (ROOT / f"icons/{size}.png").read_bytes()
            self.assertEqual(raw[28], 0)
            chunks = []
            offset = 8
            while offset < len(raw):
                length = struct.unpack(">I", raw[offset:offset+4])[0]
                if raw[offset+4:offset+8] == b"IDAT":
                    chunks.append(raw[offset+8:offset+8+length])
                offset += length + 12
            data = zlib.decompress(b"".join(chunks))
            stride = size * 4
            previous = bytearray(stride)
            rows = []
            for y in range(size):
                start = y * (stride + 1)
                method = data[start]
                row = bytearray(data[start+1:start+stride+1])
                for x in range(stride):
                    a = row[x-4] if x >= 4 else 0
                    b = previous[x]
                    c = previous[x-4] if x >= 4 else 0
                    if method == 1:
                        predictor = a
                    elif method == 2:
                        predictor = b
                    elif method == 3:
                        predictor = (a+b)//2
                    elif method == 4:
                        p = a+b-c
                        pa, pb, pc = abs(p-a), abs(p-b), abs(p-c)
                        predictor = a if pa <= pb and pa <= pc else b if pb <= pc else c
                    else:
                        self.assertEqual(method, 0)
                        predictor = 0
                    row[x] = (row[x] + predictor) & 255
                rows.append(row)
                previous = row
            for y in (0, size-1):
                for x in (0, size-1):
                    self.assertEqual(rows[y][x*4+3], 0, (size, x, y))

    def test_favicon_links(self):
        for page in ("panel.html", "popup.html", "settings.html", "pdf.html", "web-export.html"):
            self.assertIn('rel="icon" type="image/png" href="icons/32.png"', (ROOT/page).read_text())


if __name__ == "__main__":
    unittest.main()
