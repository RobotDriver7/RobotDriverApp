# Drive menu.py with a MaixPy 0.5.0-style touchscreen mock.
import sys
import types

presses = []
leds = []


class FakeImage:
    def __init__(self, size=(320, 240)):
        self.size = size
        self.circles = []

    def draw_rectangle(self, *args, **kwargs):
        return None

    def draw_string(self, *args, **kwargs):
        return None

    def draw_image(self, *args, **kwargs):
        return None

    def draw_circle(self, x, y, r, color=None, fill=False):
        self.circles.append((x, y, r))

    def compress(self, quality=50):
        return self

    def to_bytes(self):
        return b"\xff\xd8mock"


class FakeLcd(types.ModuleType):
    def init(self):
        return None

    def rotation(self, value):
        self.rot = value

    def display(self, img):
        self.last = img


class FakeTouch(types.ModuleType):
    STATUS_IDLE = 0
    STATUS_RELEASE = 1
    STATUS_PRESS = 2
    STATUS_MOVE = 3

    def __init__(self):
        super().__init__("touchscreen")
        self.queue = [(self.STATUS_IDLE, 0, 0)]

    def init(self, i2c=None):
        self.ready = True

    def read(self):
        if self.queue:
            return self.queue.pop(0)
        return (self.STATUS_IDLE, 0, 0)


class FakeLed(types.ModuleType):
    def init(self):
        return None

    def setColor(self, i, r, g, b):
        leds.append((r, g, b))

    def show(self):
        presses.append("show")


class FakeSensor(types.ModuleType):
    RGB565 = 1
    QVGA = 2
    QQVGA = 0

    def reset(self):
        return None

    def set_pixformat(self, value):
        return None

    def set_framesize(self, value):
        return None

    def run(self, value):
        return None

    def set_vflip(self, value):
        return None

    def set_hmirror(self, value):
        return None

    def set_windowing(self, value):
        return None

    def snapshot(self):
        return FakeImage()


class FakeTime(types.ModuleType):
    def ticks_ms(self):
        return 1000

    def ticks_add(self, start, delta):
        return start + delta

    def sleep_ms(self, ms):
        return None


image = types.ModuleType("image")
image.Image = FakeImage
lcd = FakeLcd("lcd")
touch = FakeTouch()
led = FakeLed("led")
sensor = FakeSensor("sensor")
clock = FakeTime("time")
sys.modules["image"] = image
sys.modules["lcd"] = lcd
sys.modules["touchscreen"] = touch
sys.modules["led"] = led
sys.modules["sensor"] = sensor
sys.modules["time"] = clock
gc = types.ModuleType("gc")
gc.collect = lambda: None
gc.mem_free = lambda: 180000
sys.modules["gc"] = gc
maix = types.ModuleType("Maix")
maix.utils = types.SimpleNamespace(heap_free=lambda: 2500000, gc_heap_size=lambda: 768432)
sys.modules["Maix"] = maix

sys.path.insert(0, "public/camera")
import menu

menu.boot(None)
assert menu.state["touch"] is True

# A panel point at the top-left of the raw sensor lands on the opposite corner
# after the 180 degree map. Preview is the first tile, around (8, 58).
# Mapped tap for that tile: raw x = 319 - 40, raw y = 239 - 80.
raw_x = 319 - 40
raw_y = 239 - 80
touch.queue = [
    (touch.STATUS_PRESS, raw_x, raw_y),
    (touch.STATUS_RELEASE, raw_x, raw_y),
]
menu.tick()
assert menu.state["screen"] == "preview", menu.state["screen"]
assert any(sample[0] == 180 and sample[1] == 0 for sample in leds), leds
assert lcd.last.circles, "press ripple was not drawn"

def tap(raw_x, raw_y):
    touch.queue = [(touch.STATUS_IDLE, 0, 0)]
    menu.tick()
    touch.queue = [(touch.STATUS_PRESS, raw_x, raw_y)]
    menu.tick()


# Back returns home. Back box is (220, 2, 96, 26), center about (260, 14).
tap(319 - 260, 239 - 14)
assert menu.state["screen"] == "home", menu.state["screen"]

for label, screen, index in (
    ("Snap test", "snap", 1),
    ("Link", "link", 2),
    ("Files", "files", 3),
    ("About", "about", 4),
    ("HUENIT home", "homeout", 5),
):
    box = menu._tile_box(index)
    tap(319 - (box[0] + 20), 239 - (box[1] + 20))
    assert menu.state["screen"] == screen, (label, menu.state["screen"])
    if screen != "homeout":
        tap(319 - 260, 239 - 14)
        assert menu.state["screen"] == "home", label
    else:
        tap(319 - 260, 239 - 14)
        assert menu.state["screen"] == "home", label

print("menu touch ok")
