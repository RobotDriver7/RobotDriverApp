# Run the camera bridge loop for thousands of passes with UART noise and no newline.
# The peak allocation must stay flat. An unbounded read() or buf += chunk fails this.
import sys
import tracemalloc
import types

PASSES = 4000
NOISE = 8000


class FakeUart:
    UART1 = 1
    UART2 = 2
    reads = 0

    def __init__(self, *args, **kwargs):
        self.lines = []
        self.usb = False

    unbounded = 0

    def read(self, n=None):
        # A missing size is the old bug: hand back a huge block.
        if n is None:
            FakeUart.unbounded += 1
            FakeUart.reads += 1
            return b"N" * NOISE
        FakeUart.reads += 1
        if self.usb and FakeUart.reads > PASSES:
            return b"CAMREPL\n"[:n]
        return (b"N" * n)

    def readinto(self, buf, nbytes=None):
        cap = len(buf) if nbytes is None else min(len(buf), nbytes)
        data = self.read(cap)
        if not data:
            return 0
        n = min(cap, len(data))
        buf[:n] = data[:n]
        return n

    def write(self, data):
        self.lines.append(data)
        return len(data)

    def init(self, *args, **kwargs):
        return None

    def any(self):
        return 0

    @staticmethod
    def repl_uart():
        port = FakeUart()
        port.usb = True
        return port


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
        self.state = {"sensor": False, "status": "Ready"}

    def boot(self, arm):
        return None

    def set_mode(self, mode):
        return None

    def set_status(self, **kwargs):
        return None

    def tick(self):
        return None

    def note_activity(self):
        return None

    def idle_ms(self):
        return 0

    def show_countdown(self, seconds):
        return None

    def show_error(self, text, stage="menu"):
        return None

    def release_for_capture(self):
        return None


machine = types.ModuleType("machine")
machine.UART = FakeUart
sys.modules["machine"] = machine
sys.modules["fpioa_manager"] = FakeFm()
sys.modules["led"] = FakeLed("led")
sys.modules["menu"] = FakeMenu()
clock = types.ModuleType("time")
ticks = {"n": 0}

def ticks_ms():
    ticks["n"] += 20
    return ticks["n"]

clock.ticks_ms = ticks_ms
clock.ticks_diff = lambda a, b: a - b
clock.ticks_add = lambda a, b: a + b
clock.sleep_ms = lambda ms: None
clock.sleep = lambda s: None
sys.modules["time"] = clock
gc_mod = types.ModuleType("gc")
gc_mod.collect = lambda: None
gc_mod.mem_free = lambda: 180000
sys.modules["gc"] = gc_mod
maix = types.ModuleType("Maix")
maix.utils = types.SimpleNamespace(heap_free=lambda: 2500000, gc_heap_size=lambda: 768432)
sys.modules["Maix"] = maix
sys.path.insert(0, "public/camera")

import bridge  # noqa: E402  the bridge loop runs on import and exits on CAMREPL

if FakeUart.unbounded:
    raise SystemExit("bridge loop used an unbounded UART read")
if FakeUart.reads < PASSES:
    raise SystemExit("bridge loop stopped early after %d reads" % FakeUart.reads)
if bridge.arm_ring.count > len(bridge.arm_ring.buf):
    raise SystemExit("arm ring grew")

# The ring itself must stay flat while noise arrives with no newline.
import rd_uart
import gc

ring = rd_uart.Ring()
tracemalloc.start()
gc.collect()
baseline = tracemalloc.get_traced_memory()[0]
peak_early = 0
peak_late = 0
for i in range(PASSES):
    ring.push(b"N" * rd_uart.READ_CAP)
    if ring.pop_line() is not None:
        raise SystemExit("noise without a newline produced a line")
    if i == 400:
        gc.collect()
        peak_early = tracemalloc.get_traced_memory()[1]
    if i % 50 == 0:
        gc.collect()
gc.collect()
current, peak_late = tracemalloc.get_traced_memory()
tracemalloc.stop()
if ring.count > len(ring.buf):
    raise SystemExit("ring count grew past the fixed buffer")
if peak_late > peak_early + 2048:
    raise SystemExit("ring peak grew from %d to %d" % (peak_early, peak_late))
if current > baseline + 4096:
    raise SystemExit("ring heap grew from %d to %d" % (baseline, current))
print("loop heap flat", "reads", FakeUart.reads, "peak", peak_late, "current", current)
