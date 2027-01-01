# RobotDriver camera screen for the HUENIT 320x240 LCD.
# English labels sized to fit each tile. Touch opens a tile. The side button is not required
# to move around this screen. Restore the camera backup to return to the factory screen.

MENU_VERSION = 2
W = 320
H = 240

BG = (28, 32, 40)
TILE = (52, 60, 74)
TILE_ON = (78, 92, 78)
INK = (244, 241, 234)
MUTED = (176, 184, 194)
GOLD = (226, 197, 106)
GREEN = (143, 212, 168)
LINE = (70, 78, 92)

TILES = (
    ("Robot Control", "robot"),
    ("AI Models", "ai"),
    ("Examples", "examples"),
    ("Robot Data", "data"),
    ("Trained AI Models", "trained"),
    ("Language", "language"),
)

AI_MODES = (
    "Face recognition",
    "Image classification",
    "Tag recognition",
    "Object detection",
    "Color recognition",
    "QR code recognition",
)

EXAMPLES = (
    "Blink the eyes",
    "Show the camera",
    "Read a color",
    "Find the mat",
)

state = {
    "screen": "home",
    "pick": 0,
    "status": "Starting",
    "phone": False,
    "streaming": False,
    "model": "",
    "note": "",
    "touch": False,
    "lcd": False,
    "usb": None,
    "arm": None,
    "lang": "English",
}


def _lcd():
    if state["lcd"]:
        return True
    try:
        import lcd
        lcd.init()
        try:
            lcd.rotation(2)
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
    if state["usb"] is not None:
        return state["usb"]
    try:
        from machine import UART
        from fpioa_manager import fm
        fm.register(4, fm.fpioa.UART2_TX, force=True)
        fm.register(5, fm.fpioa.UART2_RX, force=True)
        state["usb"] = UART(UART.UART2, 1500000, 8, 0, 0, timeout=20, read_buf_len=2048)
    except Exception:
        state["usb"] = False
    return state["usb"]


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


def _status_line():
    bits = []
    bits.append("Phone on" if state["phone"] else "Phone off")
    bits.append("Streaming" if state["streaming"] else "Not streaming")
    bits.append("Model on" if state["model"] else "Model idle")
    return "  ".join(bits)


def _fit(text, width):
    # Built-in font is 8 px wide at scale 1.
    limit = max(1, width // 8)
    if len(text) <= limit:
        return text
    return text[: max(1, limit - 1)]


def _tile_box(index):
    col = index % 2
    row = index // 2
    x = 8 + col * 156
    y = 52 + row * 60
    return x, y, 148, 56


def _draw_home(img):
    img.draw_rectangle(0, 0, W, 50, color=BG, fill=True)
    img.draw_string(8, 4, "RobotDriver", color=GOLD, scale=2)
    img.draw_string(8, 26, _fit(_status_line(), 304), color=MUTED, scale=1)
    # Pixel eyes: open when ready, shut while a picture is being taken.
    eye = GREEN if state["status"] != "Failed" else (220, 90, 70)
    img.draw_rectangle(248, 8, 18, 12, color=eye, fill=True)
    img.draw_rectangle(274, 8, 18, 12, color=eye, fill=True)
    img.draw_rectangle(254, 12, 6, 6, color=BG, fill=True)
    img.draw_rectangle(280, 12, 6, 6, color=BG, fill=True)
    for i, tile in enumerate(TILES):
        x, y, w, h = _tile_box(i)
        img.draw_rectangle(x, y, w, h, color=TILE, fill=True)
        img.draw_rectangle(x, y, w, h, color=LINE, fill=False)
        label = tile[0]
        if label == "Trained AI Models":
            img.draw_string(x + 10, y + 14, "Trained AI", color=INK, scale=1)
            img.draw_string(x + 10, y + 32, "Models", color=INK, scale=1)
        elif label == "Robot Control":
            img.draw_string(x + 10, y + 14, "Robot", color=INK, scale=1)
            img.draw_string(x + 10, y + 32, "Control", color=INK, scale=1)
        else:
            img.draw_string(x + 10, y + 22, _fit(label, w - 16), color=INK, scale=1)
        # simple icon mark
        img.draw_rectangle(x + w - 22, y + 22, 10, 10, color=GOLD, fill=True)


def _draw_list(img, title, rows):
    img.draw_rectangle(0, 0, W, H, color=BG, fill=True)
    img.draw_string(8, 8, _fit(title, 220), color=GOLD, scale=1)
    img.draw_string(250, 8, "Back", color=INK, scale=1)
    img.draw_rectangle(244, 4, 68, 22, color=LINE, fill=False)
    for i, row in enumerate(rows):
        y = 36 + i * 32
        if y > 210:
            break
        img.draw_rectangle(8, y, 304, 28, color=TILE, fill=True)
        img.draw_string(16, y + 8, _fit(row, 288), color=INK, scale=1)
    if state["note"]:
        img.draw_string(8, 220, _fit(state["note"], 304), color=GREEN, scale=1)


def _draw_robot(img):
    img.draw_rectangle(0, 0, W, H, color=BG, fill=True)
    img.draw_string(8, 8, "Robot Control", color=GOLD, scale=1)
    img.draw_string(250, 8, "Back", color=INK, scale=1)
    labels = (("X-", 16, 48), ("X+", 88, 48), ("Y-", 160, 48), ("Y+", 232, 48),
              ("Z-", 16, 112), ("Z+", 88, 112), ("Home", 160, 112))
    for text, x, y in labels:
        img.draw_rectangle(x, y, 64, 48, color=TILE, fill=True)
        img.draw_string(x + 12, y + 16, text, color=INK, scale=1)
    img.draw_string(8, 180, _fit(state["note"] or "Small moves only. No homing.", 304), color=MUTED, scale=1)
    img.draw_string(8, 204, _fit(_status_line(), 304), color=GREEN, scale=1)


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
            return int(x), int(y)
    except Exception:
        return None
    return None


def _hit(x, y, box):
    bx, by, bw, bh = box
    return bx <= x <= bx + bw and by <= y <= by + bh


def _arm_line(text):
    arm = state["arm"]
    if arm is None:
        state["note"] = "Arm not connected"
        return False
    if "G28" in text:
        state["note"] = "Homing is blocked"
        return False
    try:
        arm.write((text + "\n").encode())
        state["note"] = text
        return True
    except Exception:
        state["note"] = "Arm did not answer"
        return False


def _open(name):
    state["screen"] = name
    state["note"] = ""
    if name == "language":
        state["lang"] = "English"
        state["note"] = "English is the camera language"


def _tap_home(x, y):
    for i, tile in enumerate(TILES):
        if _hit(x, y, _tile_box(i)):
            _open(tile[1])
            return


def _tap_back(x, y):
    if _hit(x, y, (244, 4, 68, 22)):
        state["screen"] = "home"
        state["note"] = ""
        return True
    return False


def _tap_robot(x, y):
    if _tap_back(x, y):
        return
    moves = (
        ((16, 48, 64, 48), "G91"),
        ((88, 48, 64, 48), "G91"),
        ((160, 48, 64, 48), "G91"),
        ((232, 48, 64, 48), "G91"),
        ((16, 112, 64, 48), "G91"),
        ((88, 112, 64, 48), "G91"),
    )
    deltas = ("G1 X-2 F600", "G1 X2 F600", "G1 Y-2 F600", "G1 Y2 F600", "G1 Z-1 F300", "G1 Z1 F300")
    for box, _mode in moves:
        if _hit(x, y, box):
            _arm_line("G91")
            _arm_line(deltas[moves.index((box, _mode))])
            _arm_line("G90")
            return
    if _hit(x, y, (160, 112, 64, 48)):
        # Raise Z, then move to the safe pose. Never G28.
        _arm_line("G90")
        _arm_line("G1 Z30 F300")
        _arm_line("G1 X0 Y180 F1200")


def _rows_for(screen):
    if screen == "ai":
        return AI_MODES
    if screen == "examples":
        return EXAMPLES
    if screen == "data":
        return _file_rows(("/flash/RobotData.json", "/flash/RobotDatainfo.json", "/flash/HuenitDatainfo.json"))
    if screen == "trained":
        return _file_rows(("/flash/model_info.json", "/flash/rd_model.json", "/flash/camOption.json"))
    if screen == "language":
        return ("English",)
    return ()


def _file_rows(paths):
    rows = []
    for path in paths:
        try:
            f = open(path)
            text = f.read()
            f.close()
            rows.append(path.split("/")[-1] + "  " + str(len(text)) + " bytes")
        except Exception:
            rows.append(path.split("/")[-1] + "  empty")
    if not rows:
        rows.append("Nothing saved yet")
    return tuple(rows)


def _run_ai(name):
    state["note"] = name
    try:
        import sensor
        img = sensor.snapshot()
        if name == "Color recognition":
            blobs = img.find_blobs([(0, 80, 20, 80, 10, 80)], pixels_threshold=80, area_threshold=80)
            state["note"] = "Color found" if blobs else "No strong color"
            state["model"] = "Color"
        elif name == "QR code recognition":
            codes = img.find_qrcodes()
            state["note"] = codes[0].payload()[:28] if codes else "No QR code"
            state["model"] = "QR"
        elif name == "Face recognition":
            state["note"] = "Face mode uses the phone Teach project"
            state["model"] = "Face"
        else:
            state["note"] = name + " ready"
            state["model"] = name.split()[0]
    except Exception:
        state["note"] = "Camera picture not ready"


def _tap_list(x, y, screen):
    if _tap_back(x, y):
        return
    rows = _rows_for(screen)
    for i, row in enumerate(rows):
        box = (8, 36 + i * 32, 304, 28)
        if _hit(x, y, box):
            if screen == "ai":
                _run_ai(AI_MODES[i])
            elif screen == "examples":
                state["note"] = EXAMPLES[i]
            elif screen == "language":
                state["lang"] = "English"
                state["note"] = "English"
            else:
                state["note"] = row
            return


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
        import sensor
        sensor_img = None
        try:
            if _sensor():
                sensor_img = sensor.snapshot()
        except Exception:
            sensor_img = None
        canvas = _blank()
        screen = state["screen"]
        if screen == "home":
            _draw_home(canvas)
        elif screen == "robot":
            _draw_robot(canvas)
        else:
            title = {
                "ai": "AI Models",
                "examples": "Examples",
                "data": "Robot Data",
                "trained": "Trained AI Models",
                "language": "Language",
            }.get(screen, "RobotDriver")
            _draw_list(canvas, title, _rows_for(screen))
        _show(canvas)
        if sensor_img is not None:
            _stream(sensor_img)
        tap = _read_touch()
        if tap:
            x, y = tap
            if screen == "home":
                _tap_home(x, y)
            elif screen == "robot":
                _tap_robot(x, y)
            else:
                _tap_list(x, y, screen)
    except Exception:
        pass
