# RobotDriver camera screen for the HUENIT 320x240 LCD.
# Text labels only. Touch opens a tile. Restore the camera backup to return to the factory screen.
# Touch uses MaixPy 0.5.0 touchscreen.init() and read() -> (STATUS_*, x, y).
# Stock MaixPy touchscreen.read() already matches the upright LCD. HUENIT home
# uses that raw point. lcd.rotation(0) is upright, so the point is not turned.

MENU_VERSION = 7
W = 320
H = 240
# The photo of the error screen lost the left edge of every line.
# Keep text and tiles inside this margin so the 320x240 panel shows them.
LEFT = 20

BG = (28, 32, 40)
TILE = (52, 60, 74)
TILE_PRESS = (92, 108, 132)
INK = (244, 241, 234)
MUTED = (176, 184, 194)
GOLD = (226, 197, 106)
GREEN = (143, 212, 168)
LINE = (70, 78, 92)
RIPPLE = (220, 90, 70)

TILES = (
    ("Preview", "preview"),
    ("Snap test", "snap"),
    ("Link", "link"),
    ("Files", "files"),
    ("About", "about"),
    ("HUENIT home", "homeout"),
)

BACK_BOX = (208, 2, 96, 52)
SNAP_BOX = (20, 196, 120, 36)
STOCK_BOX = (20, 188, 180, 40)

state = {
    "screen": "home",
    "status": "Starting",
    "phone": False,
    "streaming": False,
    "model": "",
    "note": "",
    "touch": False,
    "touch_down": False,
    "lcd": False,
    "usb": None,
    "arm": False,
    "last_snap": 0,
    "preview": None,
    "press_box": None,
    "press_until": 0,
    "ripple": None,
    "phone_seen": "",
    "touch_dot": None,
    "version": "",
    "arm_seen": "",
    "activity_ms": 0,
}


def _lcd():
    if state["lcd"]:
        return True
    try:
        import lcd
        lcd.init()
        try:
            # rotation 2 showed the picture upside down. rotation 0 is upright.
            lcd.rotation(0)
        except Exception:
            pass
        state["lcd"] = True
        return True
    except Exception:
        return False


def _touch():
    if state["touch"]:
        return True
    try:
        import touchscreen as ts
        try:
            # Same call the HUENIT camera MicroPython examples use.
            ts.init()
        except Exception:
            from machine import I2C
            i2c = I2C(I2C.I2C0, freq=400000, scl=30, sda=31)
            ts.init(i2c)
        state["touch"] = True
        state["touch_down"] = False
        return True
    except Exception:
        return False


def _usb():
    # The bridge owns the phone USB serial. The menu does not open a second port.
    return None


def boot(arm):
    # The UART object is not proof the arm answered. Link stays down until a real reply.
    state["arm_uart"] = arm
    state["arm"] = False
    _lcd()
    _touch()
    _usb()
    state["status"] = "Ready"
    state["screen"] = "home"
    try:
        import rd_heap
        rd_heap.log("menu-boot")
    except Exception:
        pass


def note_activity():
    state["activity_ms"] = _now()


def idle_ms():
    if not state.get("activity_ms"):
        return 999999
    return max(0, _now() - state["activity_ms"])


def set_status(phone=None, streaming=None, model=None, phone_seen=None, version=None, arm_seen=None, arm=None):
    if phone is not None:
        state["phone"] = bool(phone)
    if arm is not None:
        state["arm"] = bool(arm)
    if streaming is not None:
        state["streaming"] = bool(streaming)
    if model is not None:
        state["model"] = model or ""
    if phone_seen is not None:
        state["phone_seen"] = phone_seen or ""
    if version is not None:
        state["version"] = version or ""
    if arm_seen is not None:
        state["arm_seen"] = arm_seen or ""


def set_mode(mode):
    state["status"] = mode or "Ready"


def show_countdown(seconds=3):
    try:
        import time
        for left in range(int(seconds), 0, -1):
            started = time.ticks_ms()
            while time.ticks_diff(time.ticks_ms(), started) < 1000:
                tap = _read_touch()
                if tap and _tap_back(tap[0], tap[1]):
                    return
                canvas = _blank()
                canvas.draw_string(120, 90, str(left), color=GOLD, scale=4)
                canvas.draw_string(70, 150, "Test picture", color=INK, scale=1)
                _header(canvas, "Snap test")
                _draw_ripple(canvas)
                _show(canvas)
                time.sleep_ms(40)
    except Exception:
        pass


def _link_line():
    version = state.get("version") or ""
    if state["phone"]:
        line = "Link: Phone USB, last msg " + (state.get("phone_seen") or "now")
    elif state["arm"]:
        line = "Link: Arm (UART)"
    else:
        line = "Link: Standalone - waiting for phone or arm"
    if version:
        line += "  " + version
    return line


def _status_line():
    return _link_line()


def _fit(text, width):
    limit = max(1, width // 8)
    if len(text) <= limit:
        return text
    return text[: max(1, limit - 1)]


def _tile_box(index):
    col = index % 2
    row = index // 2
    x = LEFT + col * 142
    y = 58 + row * 58
    return x, y, 136, 54


def _now():
    try:
        import time
        return time.ticks_ms()
    except Exception:
        return 0


def _pressed(box):
    if not box or not state.get("press_box"):
        return False
    if _now() and state.get("press_until") and _now() > state["press_until"]:
        return False
    return tuple(box) == tuple(state["press_box"])


def _eyes(img, mode):
    shut = mode == "Capturing"
    color = GREEN if mode == "Ready" else GOLD if mode == "Capturing" else (220, 90, 70) if mode == "Failed" else MUTED
    for x in (246, 276):
        if shut:
            img.draw_rectangle(x, 16, 22, 4, color=color, fill=True)
        else:
            img.draw_rectangle(x, 8, 22, 18, color=color, fill=True)
            img.draw_rectangle(x + 8, 13, 6, 8, color=BG, fill=True)


def _header(img, title):
    img.draw_rectangle(0, 0, W, 56, color=(18, 22, 28), fill=True)
    img.draw_string(LEFT, 16, _fit(title, 180), color=GOLD, scale=2)
    back = TILE_PRESS if _pressed(BACK_BOX) else TILE
    img.draw_rectangle(BACK_BOX[0], BACK_BOX[1], BACK_BOX[2], BACK_BOX[3], color=back, fill=True)
    img.draw_rectangle(BACK_BOX[0], BACK_BOX[1], BACK_BOX[2], BACK_BOX[3], color=GOLD, fill=False)
    img.draw_string(BACK_BOX[0] + 28, 20, "Back", color=INK, scale=1)


def _draw_home(img):
    mode = state["status"] if state["status"] in ("Ready", "Capturing", "Failed", "Starting") else "Ready"
    img.draw_rectangle(0, 0, W, 36, color=(18, 22, 28), fill=True)
    img.draw_string(LEFT, 8, "RobotDriver", color=GOLD, scale=2)
    _eyes(img, mode)
    img.draw_rectangle(0, 36, W, 16, color=(36, 42, 52), fill=True)
    label = {"Ready": "READY", "Capturing": "CAPTURING", "Failed": "FAILED", "Starting": "STARTING"}.get(mode, "READY")
    img.draw_string(LEFT, 38, label, color=GREEN if mode == "Ready" else GOLD if mode == "Capturing" else (220, 90, 70), scale=1)
    img.draw_string(LEFT + 80, 38, _fit(_status_line(), 200), color=MUTED, scale=1)
    for i, tile in enumerate(TILES):
        box = _tile_box(i)
        x, y, w, h = box
        fill = TILE_PRESS if _pressed(box) else TILE
        img.draw_rectangle(x, y, w, h, color=fill, fill=True)
        img.draw_rectangle(x, y, w, h, color=GOLD if _pressed(box) else LINE, fill=False)
        img.draw_string(x + 10, y + 20, _fit(tile[0], w - 16), color=INK, scale=1)


def _draw_preview(img, sensor_img):
    # Stock and the control-center stream script show the snapshot with lcd.display.
    # Draw the header on that same frame so the menu does not keep a second picture.
    if sensor_img is None:
        img.draw_rectangle(0, 0, W, H, color=BG, fill=True)
        img.draw_string(LEFT, 100, "Preview not ready", color=INK, scale=1)
        _header(img, "Preview")
        img.draw_string(LEFT, 220, "Live camera. Tap Back.", color=GREEN, scale=1)
        return img
    try:
        _header(sensor_img, "Preview")
        sensor_img.draw_string(LEFT, 220, "Live camera. Tap Back.", color=GREEN, scale=1)
        return sensor_img
    except Exception:
        img.draw_rectangle(0, 0, W, H, color=BG, fill=True)
        img.draw_string(LEFT, 100, "Preview not ready", color=INK, scale=1)
        _header(img, "Preview")
        return img


def _draw_snap(img):
    img.draw_rectangle(0, 0, W, H, color=BG, fill=True)
    shot = state.get("preview")
    if shot is not None:
        try:
            img.draw_image(shot, 0, 28)
        except Exception:
            pass
    _header(img, "Snap test")
    note = state["note"] or "Tap Snap to capture"
    fill = TILE_PRESS if _pressed(SNAP_BOX) else TILE
    img.draw_rectangle(SNAP_BOX[0], SNAP_BOX[1], SNAP_BOX[2], SNAP_BOX[3], color=fill, fill=True)
    img.draw_string(28, 206, "Snap", color=INK, scale=1)
    img.draw_string(140, 206, _fit(note, 170), color=GREEN, scale=1)


def _draw_text(img, title, rows):
    img.draw_rectangle(0, 0, W, H, color=BG, fill=True)
    _header(img, title)
    for i, row in enumerate(rows):
        y = 40 + i * 28
        if y > 210:
            break
        img.draw_string(LEFT, y, _fit(row, 280), color=INK, scale=1)
    img.draw_string(LEFT, 220, "Tap Back to return", color=MUTED, scale=1)


def _draw_ripple(img):
    ripple = state.get("ripple")
    if not ripple:
        return
    if _now() and state.get("press_until") and _now() > state["press_until"]:
        state["ripple"] = None
        state["press_box"] = None
        return
    x, y = ripple
    try:
        img.draw_circle(x, y, 10, color=RIPPLE, fill=False)
        img.draw_circle(x, y, 18, color=GOLD, fill=False)
    except Exception:
        img.draw_rectangle(max(0, x - 8), max(0, y - 8), 16, 16, color=RIPPLE, fill=False)


def release_for_capture():
    # The menu canvas is a 320x240 image. Drop it before a snapshot so the
    # JPEG copy has room on the K210 heap.
    state["canvas"] = None
    state["preview"] = None
    try:
        import gc
        gc.collect()
    except Exception:
        pass


def _blank():
    import image
    img = state.get("canvas")
    if img is None:
        img = image.Image(size=(W, H))
        state["canvas"] = img
    img.draw_rectangle(0, 0, W, H, color=BG, fill=True)
    return img


def _trace(err):
    try:
        import sys
        import uio
        buf = uio.StringIO()
        sys.print_exception(err, buf)
        return buf.getvalue()
    except Exception:
        return str(err)


def show_error(text, stage="menu"):
    message = str(text)
    state["note"] = message
    heap = ""
    try:
        import rd_heap
        heap = rd_heap.line(stage)
        rd_heap.log(stage, message)
    except Exception:
        heap = "stage " + str(stage)
    log = "%s screen %s\n%s" % (heap, state.get("screen"), _trace(text) if not isinstance(text, str) else message)
    try:
        f = open("/flash/rd_crash.txt", "w")
        f.write(log[:700])
        f.close()
    except Exception:
        pass
    try:
        canvas = _blank()
        canvas.draw_string(LEFT, 8, "Camera error", color=(220, 90, 70), scale=2)
        canvas.draw_string(LEFT, 36, ("stage " + str(stage))[:32], color=GOLD, scale=1)
        canvas.draw_string(LEFT, 56, message[:32], color=INK, scale=1)
        canvas.draw_string(LEFT, 76, message[32:64], color=INK, scale=1)
        canvas.draw_string(LEFT, 96, message[64:96], color=INK, scale=1)
        canvas.draw_string(LEFT, 200, "Touch still works", color=GREEN, scale=1)
        _show(canvas)
    except Exception:
        pass


def _show(img):
    if not _lcd():
        return
    try:
        import lcd
        lcd.display(img)
    except Exception:
        pass


def _map_touch(x, y):
    # Same raw point the stock HUENIT screen uses. Corners stay on the same corners.
    x = int(x)
    y = int(y)
    if x < 0:
        x = 0
    if y < 0:
        y = 0
    if x > 319:
        x = 319
    if y > 239:
        y = 239
    return x, y


def _read_touch():
    if not _touch():
        return None
    try:
        import touchscreen as ts
        reading = ts.read()
        if not reading or len(reading) < 3:
            return None
        status, x, y = reading[0], reading[1], reading[2]
        press = getattr(ts, "STATUS_PRESS", 2)
        move = getattr(ts, "STATUS_MOVE", 3)
        release = getattr(ts, "STATUS_RELEASE", 1)
        idle = getattr(ts, "STATUS_IDLE", 0)
        down = status == press or status == move
        if down and not state.get("touch_down"):
            state["touch_down"] = True
            return _map_touch(x, y)
        if status == release or status == idle or not down:
            state["touch_down"] = False
    except Exception:
        return None
    return None


def _hit(x, y, box):
    bx, by, bw, bh = box
    return bx <= x <= bx + bw and by <= y <= by + bh


def _flash_eyes():
    try:
        import led
        led.init()
        for i in range(50):
            led.setColor(i, 180, 0, 0)
        led.show()
        import time
        time.sleep_ms(120)
    except Exception:
        pass


def _mark_press(x, y, box):
    state["ripple"] = (x, y)
    state["press_box"] = box
    try:
        import time
        state["press_until"] = time.ticks_add(time.ticks_ms(), 280)
    except Exception:
        state["press_until"] = 0
    _flash_eyes()


def _tap_back(x, y):
    if _hit(x, y, BACK_BOX):
        _mark_press(x, y, BACK_BOX)
        state["screen"] = "home"
        state["note"] = ""
        return True
    return False


def _tap_home(x, y):
    for i, tile in enumerate(TILES):
        box = _tile_box(i)
        if _hit(x, y, box):
            _mark_press(x, y, box)
            state["screen"] = tile[1]
            state["note"] = ""
            if tile[1] == "homeout":
                state["note"] = "Standby, wait 10 seconds, hold unlabeled 2 seconds."
            return True
    _mark_press(x, y, None)
    return False


def _file_rows():
    rows = []
    try:
        import os
        for name in os.listdir("/flash"):
            rows.append(name)
    except Exception:
        rows.append("Flash list failed")
    return rows or ["No files"]


def _link_rows():
    return (
        _link_line(),
        "Arm UART " + ("ready" if state["arm"] else "missing"),
        "Last phone msg " + (state.get("phone_seen") or "never"),
        "Bridge " + (state["model"] or "idle"),
    )


def _about_rows():
    return (
        "RobotDriver camera",
        "Menu version %d" % MENU_VERSION,
        "Touch on" if state["touch"] else "Touch not ready",
        "Tap shows a touch dot",
        ("Touch %d,%d" % state["touch_dot"]) if state.get("touch_dot") else "Touch dot none",
        _heap_row(),
    )


def _heap_row():
    try:
        import rd_heap
        gc_free, sys_free, gc_size = rd_heap.numbers()
        return "GC %s heap %s" % (gc_free, sys_free)
    except Exception:
        return "Heap unread"


def _take_snap():
    try:
        import sensor
        if not _sensor():
            state["note"] = "Camera not ready"
            return
        release_for_capture()
        try:
            import rd_heap
            rd_heap.log("menu-snap")
        except Exception:
            pass
        tap = _read_touch()
        if tap and _tap_back(tap[0], tap[1]):
            return
        img = sensor.snapshot()
        tap = _read_touch()
        if tap and _tap_back(tap[0], tap[1]):
            return
        img.compress(quality=35)
        img.save("/flash/rd.jpg")
        img = None
        f = open("/flash/rd.jpg", "rb")
        f.seek(0, 2)
        state["last_snap"] = f.tell()
        f.close()
        state["note"] = "Saved %d bytes" % state["last_snap"]
        state["status"] = "Ready"
    except Exception:
        state["status"] = "Failed"
        state["note"] = "Snap failed"


def _stream(img):
    # Do not compress and stream every frame. A 320x240 JPEG each loop exhausts the K210 heap.
    state["streaming"] = False


def _sensor():
    if state.get("sensor"):
        return True
    try:
        import sensor
        sensor.reset()
        sensor.set_pixformat(sensor.RGB565)
        sensor.set_framesize(sensor.QVGA)
        try:
            sensor.set_windowing((320, 240))
        except Exception:
            pass
        sensor.run(1)
        sensor.set_vflip(1)
        sensor.set_hmirror(1)
        state["sensor"] = True
        state["lcd"] = False
        _lcd()
        return True
    except Exception:
        return False


def _leave_to_stock():
    # Session only. The launcher file is left unchanged.
    try:
        f = open("/flash/rd_session_stock", "w")
        f.write("1")
        f.close()
    except Exception:
        state["note"] = "Could not open HUENIT home"
        return
    try:
        import machine
        machine.reset()
    except Exception:
        state["note"] = "Unplug and reconnect for HUENIT home"


def _handle_tap(screen, x, y):
    if screen == "home":
        _tap_home(x, y)
    elif screen == "homeout":
        if _tap_back(x, y):
            return
        if _hit(x, y, STOCK_BOX):
            _mark_press(x, y, STOCK_BOX)
            _leave_to_stock()
        else:
            _mark_press(x, y, None)
    elif screen == "snap":
        if _tap_back(x, y):
            return
        if _hit(x, y, SNAP_BOX):
            _mark_press(x, y, SNAP_BOX)
            _take_snap()
        else:
            _mark_press(x, y, None)
    elif screen == "about":
        if _tap_back(x, y):
            return
        state["touch_dot"] = (int(x), int(y))
        _mark_press(x, y, None)
    else:
        if not _tap_back(x, y):
            _mark_press(x, y, None)


def tick():
    try:
        tap = _read_touch()
        if tap:
            note_activity()
            _handle_tap(state["screen"], tap[0], tap[1])
        sensor_img = None
        screen = state["screen"]
        try:
            if screen in ("preview", "snap") and _sensor():
                import sensor
                sensor_img = sensor.snapshot()
        except Exception:
            sensor_img = None
        canvas = _blank()
        if screen == "home":
            _draw_home(canvas)
        elif screen == "preview":
            canvas = _draw_preview(canvas, sensor_img)
        elif screen == "snap":
            _draw_snap(canvas)
        elif screen == "link":
            _draw_text(canvas, "Link", _link_rows())
        elif screen == "files":
            _draw_text(canvas, "Files", _file_rows())
        elif screen == "about":
            _draw_text(canvas, "About", _about_rows())
            dot = state.get("touch_dot")
            if dot:
                try:
                    canvas.draw_circle(dot[0], dot[1], 6, color=RIPPLE, fill=True)
                except Exception:
                    canvas.draw_rectangle(max(0, dot[0] - 4), max(0, dot[1] - 4), 8, 8, color=RIPPLE, fill=True)
        elif screen == "homeout":
            _draw_text(canvas, "HUENIT home", (
                "Opens the stock HUENIT app now.",
                "Press Standby.",
                "Wait about 10 seconds.",
                "Hold unlabeled button 2 seconds.",
                state["note"],
            ))
            fill = TILE_PRESS if _pressed(STOCK_BOX) else TILE
            canvas.draw_rectangle(STOCK_BOX[0], STOCK_BOX[1], STOCK_BOX[2], STOCK_BOX[3], color=fill, fill=True)
            canvas.draw_string(LEFT + 10, 200, "Open HUENIT", color=INK, scale=1)
        else:
            _draw_home(canvas)
        _draw_ripple(canvas)
        _show(canvas)
        state["ticks"] = state.get("ticks", 0) + 1
        if state["ticks"] % 50 == 0:
            try:
                import gc
                gc.collect()
            except Exception:
                pass
    except Exception as e:
        show_error(e, "menu " + str(state.get("screen")))
