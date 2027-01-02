# MaixPy 0.5.0 heap mock. A QVGA JPEG copy of 136704 bytes must not be allocated.
# The stock HUENIT freq.conf sets the GC heap to 768432 bytes.
import sys
import types
import builtins

files = {}
real_open = builtins.open


class RamFile:
    def __init__(self, path, mode):
        self.path = path
        self.mode = mode
        self.pos = 0
        if "w" in mode:
            files[path] = b""

    def write(self, data):
        files[self.path] = data if isinstance(data, (bytes, bytearray)) else str(data).encode()

    def read(self, n=-1):
        data = files.get(self.path, b"")
        if isinstance(data, str):
            data = data.encode()
        if n is None or n < 0:
            out = data[self.pos:]
            self.pos = len(data)
        else:
            out = data[self.pos:self.pos + n]
            self.pos += len(out)
            if len(out) > 45:
                track(len(out))
        if "b" not in self.mode:
            return out.decode()
        return out

    def seek(self, offset, whence=0):
        data = files.get(self.path, b"")
        if whence == 2:
            self.pos = len(data) + offset
        else:
            self.pos = offset

    def tell(self):
        return self.pos

    def close(self):
        return None


def fake_open(path, mode="r"):
    if str(path).startswith("/flash/"):
        return RamFile(path, mode)
    return real_open(path, mode)


builtins.open = fake_open

PEAK_BUDGET = 48000
SINGLE_BUDGET = 40000
live = 0
peak = 0
largest = 0
allocations = []
enforce = False


def track(size):
    global live, peak, largest
    size = int(size)
    allocations.append(size)
    if size > largest:
        largest = size
    live += size
    if live > peak:
        peak = live
    if enforce and size > SINGLE_BUDGET:
        raise MemoryError("memory allocation failed, allocating %d bytes" % size)


def release(size):
    global live
    live = max(0, live - int(size))


class FakeImage:
    def __init__(self, w=160, h=120, payload=None, size=None):
        if size:
            w, h = size
        self.w = w
        self.h = h
        self.payload = payload if payload is not None else (b"\xff\xd8" + b"q" * 1800 + b"\xff\xd9")
        # Sensor frames live in the camera framebuffer, not the MicroPython GC heap.
        self.heap = 0

    def compress(self, quality=35):
        # compress() is in place on MaixPy 0.5.0. The JPEG stays in this image,
        # which lives in the system heap, not the MicroPython GC heap.
        self.w = len(self.payload)
        self.h = 1
        return self

    def to_bytes(self):
        # v0.5.0 copies the whole image onto the GC heap. Snap must not call this.
        track(len(self.payload))
        raise AssertionError("to_bytes copies the whole JPEG")

    def save(self, path):
        files[path] = self.payload

    def draw_rectangle(self, *args, **kwargs):
        return None

    def draw_string(self, *args, **kwargs):
        return None

    def resize(self, w, h):
        raise AssertionError("resize allocates a second full image")

    def __len__(self):
        return len(self.payload)


class FakeSensor(types.ModuleType):
    RGB565 = 1
    QVGA = 2
    QQVGA = 0

    def __init__(self):
        super().__init__("sensor")
        self.framesize = None

    def reset(self):
        return None

    def set_pixformat(self, value):
        return None

    def set_framesize(self, value):
        self.framesize = value

    def set_windowing(self, value):
        self.window = value

    def skip_frames(self, time=0):
        return None

    def run(self, value):
        return None

    def set_vflip(self, value):
        return None

    def set_hmirror(self, value):
        return None

    def set_auto_gain(self, value):
        return None

    def set_auto_whitebal(self, value):
        return None

    def set_auto_exposure(self, value):
        return None

    def snapshot(self):
        # QVGA frames and the JPEG live in the system heap. A GC copy of 136704
        # bytes is what failed on the camera, so snap must not call to_bytes().
        return FakeImage(320, 240, b"\xff\xd8" + b"x" * 136700 + b"\xff\xd9")


class FakeUart:
    UART1 = 1
    UART2 = 2

    def __init__(self, *args, **kwargs):
        self.lines = []

    def read(self, n=None):
        return None

    def readinto(self, buf, nbytes=None):
        return 0

    def write(self, data):
        self.lines.append(data)
        return len(data)

    def init(self, *args, **kwargs):
        return None

    @staticmethod
    def repl_uart():
        return FakeUart()


class FakeFm(types.ModuleType):
    class fpioa:
        UART1_TX = 1
        UART1_RX = 2
        UART2_TX = 3
        UART2_RX = 4

    def __init__(self):
        super().__init__("fpioa_manager")
        self.fm = self

    def register(self, *args, **kwargs):
        return None


class FakeLed(types.ModuleType):
    def init(self):
        return None

    def setColor(self, *args):
        return None

    def show(self):
        return None


class FakeMenu(types.ModuleType):
    def __init__(self):
        super().__init__("menu")
        self.state = {"sensor": False}
        self.released = False

    def boot(self, arm):
        return None

    def release_for_capture(self):
        self.released = True
        # Menu canvas is 320x240x2. Releasing it is what frees the heap.
        release(320 * 240 * 2)

    def set_mode(self, mode):
        return None

    def tick(self):
        return None

    def show_countdown(self, seconds):
        return None

    def show_error(self, text):
        return None


machine = types.ModuleType("machine")
machine.UART = FakeUart
sensor = FakeSensor()
menu = FakeMenu()
# Pretend the menu canvas is already allocated, as it is while the screen is up.
track(320 * 240 * 2)
peak = 0
largest = 0
allocations = []

sys.modules["machine"] = machine
sys.modules["fpioa_manager"] = FakeFm()
sys.modules["led"] = FakeLed("led")
sys.modules["sensor"] = sensor
sys.modules["menu"] = menu
image_mod = types.ModuleType("image")
image_mod.Image = FakeImage
sys.modules["image"] = image_mod
lcd_mod = types.ModuleType("lcd")
lcd_mod.init = lambda freq=None: None
lcd_mod.rotation = lambda value: None
lcd_mod.clear = lambda color=None: None
lcd_mod.display = lambda img: None
lcd_mod.draw_string = lambda *args, **kwargs: None
sys.modules["lcd"] = lcd_mod
clock = types.ModuleType("time")
clock.ticks_ms = lambda: 0
clock.ticks_diff = lambda a, b: a - b
clock.sleep_ms = lambda ms: None
clock.sleep = lambda s: None
sys.modules["time"] = clock
sys.modules["ubinascii"] = __import__("binascii")
gc_mod = types.ModuleType("gc")
gc_mod.collect = lambda: None
gc_mod.mem_free = lambda: 200000
sys.modules["gc"] = gc_mod
maix = types.ModuleType("Maix")
utils = types.SimpleNamespace(heap_free=lambda: 3000000, gc_heap_size=lambda: 768432)
maix.utils = utils
sys.modules["Maix"] = maix
sys.path.insert(0, "public/camera")

source = open("public/camera/bridge.py").read().split("\nload_lab()\n", 1)[0]
scope = {"__name__": "bridge_heap_mock"}
exec(compile(source, "public/camera/bridge.py", "exec"), scope)

assert menu.released is False
enforce = True
peak = 0
largest = 0
allocations = []
scope["reply_port"] = FakeUart()
scope["snap"](35, True)
assert menu.released is True, "menu canvas was not released before the snapshot"
assert sensor.framesize == sensor.QVGA, sensor.framesize
assert largest <= SINGLE_BUDGET, (largest, allocations)
assert peak <= PEAK_BUDGET, (peak, allocations)
assert 136704 not in allocations, allocations
crash = files.get("/flash/rd_crash.txt", b"")
if isinstance(crash, bytes):
    crash = crash.decode()
assert "gc " in crash and "sys " in crash, crash
print("heap budget ok", "peak", peak, "largest", largest)
