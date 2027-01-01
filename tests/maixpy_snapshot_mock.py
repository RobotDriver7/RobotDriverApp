# Mock the MaixPy v0.5 image API: compress() returns an Image, not bytes.
class Image:
    def __init__(self, data):
        self._data = data

    def compress(self, quality=50):
        return Image(b"\xff\xd8" + self._data)

    def to_bytes(self):
        return self._data

    def __len__(self):
        raise TypeError("object of type 'Image' has no len()")


img = Image(b"jpeg-bytes")
jpg = img.compress(quality=50)
try:
    len(jpg)
    raise SystemExit("compress result should not support len")
except TypeError:
    pass
raw = jpg.to_bytes() if hasattr(jpg, "to_bytes") else jpg
assert raw == b"\xff\xd8jpeg-bytes" or raw.startswith(b"\xff\xd8")
print("ok", len(raw))
