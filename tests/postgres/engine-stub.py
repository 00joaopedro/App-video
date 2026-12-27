"""Somente para integração. PNG sólido sem IA; nunca escolher este programa no piloto."""
import json
import os
import struct
import sys
import zlib

assert "AGENT_TOKEN" not in os.environ and "DATABASE_URL" not in os.environ
if sys.argv[1:] == ['--ready']:
    sys.exit(0)
job = json.load(sys.stdin)
assert set(job) == {"width", "height", "prompt"}
w, h = job["width"], job["height"]


def chunk(tag, payload):
    return (struct.pack(">I", len(payload)) + tag + payload +
            struct.pack(">I", zlib.crc32(tag + payload)))


sys.stdout.buffer.write(
    b"\x89PNG\r\n\x1a\n" +
    chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) +
    chunk(b"IDAT", zlib.compress((b"\x00" + b"\x14\x28\xaf" * w) * h)) +
    chunk(b"IEND", b""))
