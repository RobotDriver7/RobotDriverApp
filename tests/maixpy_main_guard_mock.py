# Launch guard: a crashing main.py must print CAMERR and try to draw the fault.
import sys
import types

printed = []
drawn = []
files = {}

import builtins
real_open = builtins.open


def fake_open(path, mode="r"):
    if "w" in mode:
        class Writer:
            def write(self, text):
                files[path] = text

            def close(self):
                return None
        return Writer()
    if path not in files:
        raise OSError(path)
    class Reader:
        def read(self):
            return files[path]

        def close(self):
            return None
    return Reader()


builtins.open = fake_open
builtins.print = lambda *args, **kwargs: printed.append(" ".join(str(a) for a in args))

gc = types.ModuleType("gc")
gc.collect = lambda: None
sys.modules["gc"] = gc

lcd = types.ModuleType("lcd")
lcd.init = lambda freq=None: drawn.append("init")
lcd.rotation = lambda value: None
lcd.clear = lambda color=None: drawn.append("clear")
lcd.display = lambda img: drawn.append("display")
lcd.draw_string = lambda *args, **kwargs: drawn.append("text")
sys.modules["lcd"] = lcd

image = types.ModuleType("image")


class FakeImage:
    def __init__(self, size=(320, 240)):
        self.size = size

    def draw_rectangle(self, *args, **kwargs):
        return None

    def draw_string(self, *args, **kwargs):
        drawn.append("paint")


image.Image = FakeImage
sys.modules["image"] = image

machine = types.ModuleType("machine")


class FakeUart:
    UART1 = 1

    def __init__(self, *args, **kwargs):
        self.lines = []

    def write(self, data):
        printed.append(data.decode() if isinstance(data, (bytes, bytearray)) else str(data))
        return len(data)

    def init(self, *args, **kwargs):
        return None

    @staticmethod
    def repl_uart():
        return FakeUart()


machine.UART = FakeUart
machine.reset = lambda: printed.append("reset")
sys.modules["machine"] = machine

fpioa = types.ModuleType("fpioa_manager")


class Fm:
    class fpioa:
        UART1_TX = 1
        UART1_RX = 2

    def register(self, *args, **kwargs):
        return None


fpioa.fm = Fm()
sys.modules["fpioa_manager"] = fpioa

time_mod = types.ModuleType("time")
time_mod.sleep = lambda seconds: printed.append("sleep")
sys.modules["time"] = time_mod

bridge = types.ModuleType("bridge")
raise_on_import = True


class Boom(types.ModuleType):
    def __init__(self):
        super().__init__("bridge")

    def __getattr__(self, name):
        raise RuntimeError("bridge boom")


# Importing bridge fails, which is the white-LCD crash path.
sys.modules["bridge"] = None

sys.path.insert(0, "public/camera")
try:
    import main  # noqa: F401
except Exception as exc:
    raise SystemExit("main.py guard leaked: %s" % exc)

assert any("CAMERR" in line for line in printed), printed
assert any("RDCAM BOOT" in line for line in printed), printed
assert "display" in drawn or "text" in drawn or "paint" in drawn, drawn
assert "/flash/rd_huenit_once" not in files
assert "/flash/rd_session_stock" not in files
assert "reset" not in printed
sys.stdout.write("main guard ok\n")
