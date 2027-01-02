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
    def init(self, freq=None):
        return None

    def rotation(self, value):
        self.rot = value

    def clear(self, color=None):
        return None

    def draw_string(self, *args, **kwargs):
        return None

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

    def skip_frames(self, time=0):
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

# Raw touch points match the upright picture. Preview is the first tile.
raw_x = 40
raw_y = 80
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


# Back returns home. Back box is (208, 2, 96, 26), center about (260, 14).
tap(260, 14)
assert menu.state["screen"] == "home", menu.state["screen"]

for label, screen, index in (
    ("Snap test", "snap", 1),
    ("Link", "link", 2),
    ("Files", "files", 3),
    ("About", "about", 4),
    ("HUENIT home", "homeout", 5),
):
    box = menu._tile_box(index)
    tap(box[0] + 20, box[1] + 20)
    assert menu.state["screen"] == screen, (label, menu.state["screen"])
    tap(260, 14)
    assert menu.state["screen"] == "home", label

# Corners stay on the same corners.
for corner in ((0, 0), (319, 0), (0, 239), (319, 239)):
    assert menu._map_touch(corner[0], corner[1]) == corner, corner

# Snap test Back works, including after a capture.
box = menu._tile_box(1)
tap(box[0] + 20, box[1] + 20)
assert menu.state["screen"] == "snap", menu.state["screen"]
menu._take_snap()
assert menu.state["screen"] == "snap", menu.state["screen"]
tap(260, 14)
assert menu.state["screen"] == "home", menu.state["screen"]

# About shows the mapped touch dot.
box = menu._tile_box(4)
tap(box[0] + 20, box[1] + 20)
assert menu.state["screen"] == "about"
tap(12, 220)
assert menu.state["touch_dot"] == (12, 220), menu.state["touch_dot"]
tap(260, 14)
assert menu.state["screen"] == "home"

# Phone link follows a CAMPING heartbeat.
menu.set_status(phone=True, phone_seen="2 s ago", version="v19")
rows = menu._link_rows()
assert "Link: Phone USB, last msg 2 s ago" in rows[0], rows
assert "v19" in rows[0], rows
assert "Phone: not connected" not in rows[0]
menu.boot(object())
menu.set_status(phone=False, phone_seen="never", version="v19")
assert menu._link_line() == "Link: Standalone - waiting for phone or arm  v19", menu._link_line()
menu.set_status(arm=True, phone=False, version="v19")
assert menu._link_line() == "Link: Arm (UART)  v19", menu._link_line()
menu.set_status(phone=True, phone_seen="now", arm=True, version="v19")
assert menu._link_line().startswith("Link: Phone USB"), menu._link_line()
menu.boot(None)
menu.set_status(phone=False, arm=False, version="v19")
assert menu._link_line() == "Link: Standalone - waiting for phone or arm  v19", menu._link_line()

print("menu touch ok")
