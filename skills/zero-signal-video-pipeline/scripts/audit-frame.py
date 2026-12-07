#!/usr/bin/env python3
"""Compare a clip frame against the identity-kit frame with an average
hash (aHash), stdlib only.

Contract: `python3 scripts/audit-frame.py <kit-frame.png>
<clip-frame.png>` prints the Hamming distance between the two 8x8
average hashes (0 = identical, 64 = opposite) and exits 0 when the
distance is at most 10, 1 when it is larger. A large distance means
re-render the clip — never reword the prompt. The judgement stays
human: a hash cannot see a wrong expression, so always look at the
frame too. Only PNG frames are decoded; anything else exits 2.
"""

import struct
import sys
import zlib


def read_png_grey(path: str) -> tuple[int, int, list[int]]:
    with open(path, "rb") as handle:
        data = handle.read()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a PNG file")
    pos = 8
    width = height = 0
    bit_depth = color_type = 0
    idat = b""
    while pos < len(data):
        length = struct.unpack(">I", data[pos:pos + 4])[0]
        kind = data[pos + 4:pos + 8]
        chunk = data[pos + 8:pos + 8 + length]
        if kind == b"IHDR":
            width, height, bit_depth, color_type = struct.unpack(">IIBB", chunk[:10])
        elif kind == b"IDAT":
            idat += chunk
        elif kind == b"IEND":
            break
        pos += 12 + length
    if bit_depth != 8 or color_type not in (0, 2, 6):
        raise ValueError("only 8-bit greyscale, RGB or RGBA PNGs are supported")
    channels = {0: 1, 2: 3, 6: 4}[color_type]
    raw = zlib.decompress(idat)
    stride = width * channels
    pixels: list[int] = []
    prev = bytearray(stride)
    offset = 0
    for _ in range(height):
        filter_type = raw[offset]
        offset += 1
        line = bytearray(raw[offset:offset + stride])
        offset += stride
        if filter_type == 1:
            for i in range(channels, stride):
                line[i] = (line[i] + line[i - channels]) & 0xFF
        elif filter_type == 2:
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 0xFF
        elif filter_type == 3:
            for i in range(stride):
                left = line[i - channels] if i >= channels else 0
                line[i] = (line[i] + (left + prev[i]) // 2) & 0xFF
        elif filter_type == 4:
            for i in range(stride):
                a = line[i - channels] if i >= channels else 0
                b = prev[i]
                c = prev[i - channels] if i >= channels else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pred = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[i] = (line[i] + pred) & 0xFF
        elif filter_type != 0:
            raise ValueError(f"unknown PNG filter {filter_type}")
        for x in range(width):
            base = x * channels
            if channels == 1:
                pixels.append(line[base])
            else:
                pixels.append((line[base] * 299 + line[base + 1] * 587 + line[base + 2] * 114) // 1000)
        prev = line
    return width, height, pixels


def average_hash(width: int, height: int, pixels: list[int]) -> int:
    cell_w = max(1, width // 8)
    cell_h = max(1, height // 8)
    cells: list[int] = []
    for cy in range(8):
        for cx in range(8):
            total = count = 0
            for y in range(cy * cell_h, min(height, (cy + 1) * cell_h)):
                for x in range(cx * cell_w, min(width, (cx + 1) * cell_w)):
                    total += pixels[y * width + x]
                    count += 1
            cells.append(total // max(1, count))
    mean = sum(cells) // len(cells)
    bits = 0
    for i, value in enumerate(cells):
        if value > mean:
            bits |= 1 << i
    return bits


def main(argv: list[str]) -> int:
    if len(argv) != 3:
        print("usage: audit-frame.py <kit-frame.png> <clip-frame.png>")
        return 2
    try:
        first = average_hash(*read_png_grey(argv[1]))
        second = average_hash(*read_png_grey(argv[2]))
    except (OSError, ValueError, zlib.error) as error:
        print(f"could not compare frames: {error}")
        return 2
    distance = bin(first ^ second).count("1")
    print(f"aHash distance: {distance}/64")
    if distance <= 10:
        print("within tolerance — check the frame by eye, then keep it.")
        return 0
    print("outside tolerance — re-render the clip; do not reword the prompt.")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
