# Fixed UART line buffer for the camera bridge loop.
# A plain buf += uart.read() grows a new bytes object every pass. This keeps one
# preallocated bytearray and drops a line that never ends.

READ_CAP = 64
LINE_MAX = 160
RING = 256


class Ring(object):
    def __init__(self):
        self.buf = bytearray(RING)
        self.view = memoryview(self.buf)
        self.head = 0
        self.tail = 0
        self.count = 0
        self.line = 0
        self.dropping = False
        self.scratch = bytearray(READ_CAP)

    def clear(self):
        self.head = 0
        self.tail = 0
        self.count = 0
        self.line = 0
        self.dropping = False

    def push(self, data):
        if not data:
            return
        for b in data:
            if self.dropping:
                if b == 10:
                    self.dropping = False
                    self.line = 0
                continue
            if self.line >= LINE_MAX or self.count >= RING:
                self._drop_partial()
                if b == 10:
                    self.dropping = False
                    self.line = 0
                continue
            self.buf[self.tail] = b
            self.tail += 1
            if self.tail >= RING:
                self.tail = 0
            self.count += 1
            self.line += 1
            if b == 10:
                self.line = 0

    def _drop_partial(self):
        # Throw away the unfinished line. Later bytes stay dropped until newline.
        while self.count:
            b = self.buf[self.head]
            self.head += 1
            if self.head >= RING:
                self.head = 0
            self.count -= 1
            if b == 10:
                break
        self.dropping = True
        self.line = 0

    def pop_line(self):
        if self.count == 0:
            return None
        n = 0
        idx = self.head
        found = False
        while n < self.count:
            if self.buf[idx] == 10:
                found = True
                n += 1
                break
            idx += 1
            if idx >= RING:
                idx = 0
            n += 1
        if not found:
            return None
        out = bytearray(n)
        for i in range(n):
            out[i] = self.buf[self.head]
            self.head += 1
            if self.head >= RING:
                self.head = 0
            self.count -= 1
        return out


def read_chunk(uart, scratch):
    # Never call uart.read() with no size. A backlog must not become one allocation.
    n = None
    try:
        n = uart.readinto(scratch)
    except Exception:
        n = None
    if n:
        return memoryview(scratch)[:n]
    try:
        data = uart.read(READ_CAP)
    except Exception:
        data = None
    if not data:
        return None
    if len(data) > READ_CAP:
        data = data[:READ_CAP]
    return data
