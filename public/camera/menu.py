# RobotDriver camera screen for the HUENIT 320x240 LCD.
# Text labels only. Touch opens a tile. Restore the camera backup to return to the factory screen.

MENU_VERSION = 3
W = 320
H = 240

BG = (28, 32, 40)
TILE = (52, 60, 74)
INK = (244, 241, 234)
MUTED = (176, 184, 194)
GOLD = (226, 197, 106)
GREEN = (143, 212, 168)
LINE = (70, 78, 92)

TILES = (
    ("Preview", "preview"),
    ("Snap test", "snap"),
    ("Link", "link"),
    ("Files", "files"),
    ("About", "about"),
    ("HUENIT home", "homeout"),
)

state = {
    "screen": "home",
    "status": "Starting",
    "phone": False,
    "streaming": False,
    "model": "",
    "note": "",
    "touch": False,
    "lcd": False,
    "usb": None,
    "arm": None,
    "last_snap": 0,
    "preview": None,
}


def _lcd():
    if state["lcd"]:
        return True
    try:
        import lcd
        lcd.init()
        try:
            # Previous build used rotation 2 and the owner saw the screen upside down.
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
        ts.init()
        state["touch"] = True
        return True
    except Exception:
        return False


def _usb():
    # The bridge owns the phone USB serial. The menu does not open a second port.
    return None


def boot(arm):
    state["arm"] = arm
    _lcd()
    _touch()
    _usb()
    state["status"] = "Ready"
    state["screen"] = "home"


def set_status(phone=None, streaming=None, model=None):
    if phone is not None:
        state["phone"] = bool(phone)
    if streaming is not None:
        state["streaming"] = bool(streaming)
    if model is not None:
        state["model"] = model or ""


def set_mode(mode):
    state["status"] = mode or "Ready"


def _status_line():
    bits = []
    bits.append("Phone on" if state["phone"] else "Phone off")
    bits.append("Streaming" if state["streaming"] else "Not streaming")
    bits.append(state["model"] or "No model")
    return "  ".join(bits)


def _fit(text, width):
    limit = max(1, width // 8)
    if len(text) <= limit:
        return text
    return text[: max(1, limit - 1)]


def _tile_box(index):
    col = index % 2
    row = index // 2
    x = 8 + col * 156
    y = 58 + row * 58
    return x, y, 148, 54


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
    img.draw_rectangle(0, 0, W, 28, color=(18, 22, 28), fill=True)
    img.draw_string(8, 6, _fit(title, 200), color=GOLD, scale=2)
    img.draw_rectangle(248, 4, 64, 20, color=TILE, fill=True)
    img.draw_string(260, 6, "Back", color=INK, scale=1)


def _draw_home(img):
    mode = state["status"] if state["status"] in ("Ready", "Capturing", "Failed", "Starting") else "Ready"
    img.draw_rectangle(0, 0, W, 36, color=(18, 22, 28), fill=True)
    img.draw_string(8, 8, "RobotDriver", color=GOLD, scale=2)
    _eyes(img, mode)
    img.draw_rectangle(0, 36, W, 16, color=(36, 42, 52), fill=True)
    label = {"Ready": "READY", "Capturing": "CAPTURING", "Failed": "FAILED", "Starting": "STARTING"}.get(mode, "READY")
    img.draw_string(8, 38, label, color=GREEN if mode == "Ready" else GOLD if mode == "Capturing" else (220, 90, 70), scale=1)
    img.draw_string(88, 38, _fit(_status_line(), 220), color=MUTED, scale=1)
    for i, tile in enumerate(TILES):
        x, y, w, h = _tile_box(i)
        img.draw_rectangle(x, y, w, h, color=TILE, fill=True)
        img.draw_rectangle(x, y, w, h, color=LINE, fill=False)
        img.draw_string(x + 10, y + 20, _fit(tile[0], w - 16), color=INK, scale=1)


def _draw_preview(img, sensor_img):
    img.draw_rectangle(0, 0, W, H, color=BG, fill=True)
    if sensor_img is not None:
        try:
            img.draw_image(sensor_img, 0, 0)
        except Exception:
            img.draw_string(8, 100, "Preview not ready", color=INK, scale=1)
    _header(img, "Preview")
    img.draw_string(8, 220, "Live camera for aiming", color=GREEN, scale=1)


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
    img.draw_rectangle(8, 196, 120, 36, color=TILE, fill=True)
    img.draw_string(28, 206, "Snap", color=INK, scale=1)
    img.draw_string(140, 206, _fit(note, 170), color=GREEN, scale=1)


def _draw_text(img, title, rows):
    img.draw_rectangle(0, 0, W, H, color=BG, fill=True)
    _header(img, title)
    for i, row in enumerate(rows):
        y = 40 + i * 28
        if y > 210:
            break
        img.draw_string(12, y, _fit(row, 296), color=INK, scale=1)


def _blank():
    import image
    img = image.Image(size=(W, H))
    img.draw_rectangle(0, 0, W, H, color=BG, fill=True)
    return img


def _show(img):
    if not _lcd():
        return
    try:
        import lcd
        lcd.display(img)
    except Exception:
        pass


def _read_touch():
    if not _touch():
        return None
    try:
        import touchscreen as ts
        status, x, y = ts.read()
        if status == ts.TOUCH_BEGIN or status == getattr(ts, "TOUCH_END", -1):
            # Match the 180 degree display flip.
            return 319 - int(x), 239 - int(y)
    except Exception:
        return None
    return None


def _hit(x, y, box):
    bx, by, bw, bh = box
    return bx <= x <= bx + bw and by <= y <= by + bh


def _tap_back(x, y):
    if _hit(x, y, (244, 4, 68, 22)):
        state["screen"] = "home"
        state["note"] = ""
        return True
    return False


def _tap_home(x, y):
    for i, tile in enumerate(TILES):
        if _hit(x, y, _tile_box(i)):
            state["screen"] = tile[1]
            state["note"] = ""
            if tile[1] == "homeout":
                state["note"] = "Short-press Standby for the HUENIT home screen"
            return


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
        "USB picture stream on",
        "Arm UART " + ("ready" if state["arm"] else "missing"),
        "Phone " + ("seen" if state["phone"] else "not seen"),
        "Bridge " + (state["model"] or "idle"),
        state["note"] or "Waiting for the phone",
    )


def _about_rows():
    return (
        "RobotDriver camera",
        "Menu version %d" % MENU_VERSION,
        "Bridge screen",
        "HUENIT camera only",
    )


def _take_snap():
    try:
        import sensor
        if not _sensor():
            state["note"] = "Camera not ready"
            return
        img = sensor.snapshot()
        state["preview"] = img
        jpg = img.compress(quality=35)
        state["last_snap"] = len(jpg.to_bytes())
        state["note"] = "Saved %d bytes" % state["last_snap"]
        state["status"] = "Ready"
    except Exception:
        state["status"] = "Failed"
        state["note"] = "Snap failed"


def _stream(img):
    usb = _usb()
    if not usb:
        state["streaming"] = False
        return
    try:
        jpg = img.compress(quality=60)
        usb.write(jpg)
        state["streaming"] = True
        state["phone"] = True
    except Exception:
        state["streaming"] = False


def _sensor():
    if state.get("sensor"):
        return True
    try:
        import sensor
        sensor.reset()
        sensor.set_pixformat(sensor.RGB565)
        sensor.set_framesize(sensor.QVGA)
        sensor.run(1)
        sensor.set_vflip(1)
        sensor.set_hmirror(1)
        state["sensor"] = True
        return True
    except Exception:
        return False


def tick():
    try:
        sensor_img = None
        try:
            if _sensor():
                import sensor
                sensor_img = sensor.snapshot()
        except Exception:
            sensor_img = None
        canvas = _blank()
        screen = state["screen"]
        if screen == "home":
            _draw_home(canvas)
        elif screen == "preview":
            _draw_preview(canvas, sensor_img)
        elif screen == "snap":
            _draw_snap(canvas)
        elif screen == "link":
            _draw_text(canvas, "Link", _link_rows())
        elif screen == "files":
            _draw_text(canvas, "Files", _file_rows())
        elif screen == "about":
            _draw_text(canvas, "About", _about_rows())
        elif screen == "homeout":
            _draw_text(canvas, "HUENIT home", (
                "This stops the RobotDriver screen.",
                "Short-press Standby once.",
                "Wait for the HUENIT home screen.",
                state["note"],
            ))
        else:
            _draw_home(canvas)
        _show(canvas)
        if sensor_img is not None and screen != "preview":
            _stream(sensor_img)
        elif sensor_img is not None:
            _stream(sensor_img)
        tap = _read_touch()
        if tap:
            x, y = tap
            if screen == "home":
                _tap_home(x, y)
            elif screen == "snap":
                if not _tap_back(x, y) and _hit(x, y, (8, 196, 120, 36)):
                    _take_snap()
            else:
                _tap_back(x, y)
    except Exception:
        pass
