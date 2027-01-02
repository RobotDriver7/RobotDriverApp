# Chunked camera file writes. Lines stay under the UART buffer.
# CAMFILE K name          copy name to name.rdbak when no backup exists
# CAMFILE B name size sum start name.rdpart
# CAMFILE D name seq sum hex
# CAMFILE N name          bytes already in name.rdpart
# CAMFILE E name sum      check the part, then replace name
# CAMFILE Q name          size and sum of name
# CAMFILE U name          put name.rdbak back

ALLOW = (
    "bridge.py",
    "menu.py",
    "main.py",
    "boot.py",
    "rd_heap.py",
    "rd_uart.py",
    "rd_link.py",
    "rd_find.py",
    "rd_job.py",
    "rd_ai.py",
    "rd_lcd.py",
    "safe_main.py",
    "rd_file.py",
    "rd_version",
)

_part = None
_name = ""
_seq = 0
_size = 0


def _sum_bytes(data):
    total = 0
    for b in data:
        total = (total + b) & 0xFFFF
    return total


def _close(handle):
    try:
        if handle:
            handle.close()
    except Exception:
        pass


def _sum_file(path):
    total = 0
    size = 0
    f = None
    try:
        f = open(path, "rb")
        while True:
            chunk = f.read(64)
            if not chunk:
                break
            size += len(chunk)
            total = (total + _sum_bytes(chunk)) & 0xFFFF
    finally:
        _close(f)
    return size, total


def _path(name):
    return "/flash/" + name


def _copy(src, dst):
    incoming = None
    outgoing = None
    try:
        incoming = open(src, "rb")
        outgoing = open(dst, "wb")
        while True:
            chunk = incoming.read(64)
            if not chunk:
                break
            outgoing.write(chunk)
    finally:
        _close(outgoing)
        _close(incoming)


def _exists(path):
    f = None
    try:
        f = open(path, "rb")
        return True
    except Exception:
        return False
    finally:
        _close(f)


def handle(line):
    global _part, _name, _seq, _size
    parts = line.split()
    if len(parts) < 3 or parts[0] != "CAMFILE":
        return "CAMERR file"
    op = parts[1]
    name = parts[2]
    if name not in ALLOW:
        return "CAMERR file_name"
    path = _path(name)
    try:
        if op == "K":
            bak = path + ".rdbak"
            if _exists(path) and not _exists(bak):
                _copy(path, bak)
            return "CAMFILE OK K " + name
        if op == "B" and len(parts) >= 5:
            if _part:
                try:
                    _part.close()
                except Exception:
                    pass
            _name = name
            _seq = 0
            _size = int(parts[3])
            _part = open(path + ".rdpart", "wb")
            return "CAMFILE OK B " + name
        if op == "D" and len(parts) >= 6:
            if not _part or name != _name:
                return "CAMERR file_seq"
            seq = int(parts[3])
            raw = _unhex(parts[5])
            if seq != _seq or _sum_bytes(raw) != int(parts[4]):
                return "CAMERR file_sum"
            _part.write(raw)
            _seq += 1
            return "CAMFILE OK D " + name + " " + str(seq)
        if op == "N":
            if not _exists(path + ".rdpart"):
                return "CAMFILE AT " + name + " 0"
            size, _total = _sum_file(path + ".rdpart")
            return "CAMFILE AT " + name + " " + str(size)
        if op == "R" and len(parts) >= 4:
            offset = int(parts[3])
            if not _exists(path + ".rdpart"):
                return "CAMERR file_seq"
            size, _total = _sum_file(path + ".rdpart")
            if size != offset or offset % 32:
                return "CAMERR file_seq"
            if _part:
                try:
                    _part.close()
                except Exception:
                    pass
            _name = name
            _size = size
            _seq = offset // 32
            _part = open(path + ".rdpart", "ab")
            return "CAMFILE OK R " + name + " " + str(offset)
        if op == "E" and len(parts) >= 4:
            if _part:
                _part.close()
                _part = None
            size, total = _sum_file(path + ".rdpart")
            expect = int(parts[4]) if len(parts) > 4 else _size
            if size != expect or total != int(parts[3]):
                return "CAMERR file_crc"
            _copy(path + ".rdpart", path)
            try:
                import os
                os.sync()
            except Exception:
                pass
            return "CAMFILE OK E " + name + " " + str(size)
        if op == "Q":
            if not _exists(path):
                return "CAMFILE SUM " + name + " 0 0"
            size, total = _sum_file(path)
            return "CAMFILE SUM " + name + " " + str(size) + " " + str(total)
        if op == "U":
            bak = path + ".rdbak"
            if not _exists(bak):
                return "CAMERR file_bak"
            _copy(bak, path)
            try:
                import os
                os.sync()
            except Exception:
                pass
            return "CAMFILE OK U " + name
    except Exception as e:
        try:
            if _part:
                _part.close()
        except Exception:
            pass
        _part = None
        return "CAMERR file " + str(e)[:40].replace(" ", "_")
    return "CAMERR file"


def _unhex(text):
    out = bytearray()
    for i in range(0, len(text), 2):
        out.append(int(text[i:i + 2], 16))
    return out
