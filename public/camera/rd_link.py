# Arm link proof and the hung-script watchdog. UART1 noise is not a link.
import time

linked = False
beat_ms = 0
_menu = None
_led = None


def arm_reply_ok(raw):
    try:
        text = raw.decode() if isinstance(raw, (bytes, bytearray)) else str(raw or "")
    except Exception:
        return False
    for line in text.replace("\r", "\n").split("\n"):
        piece = line.strip()
        if piece == "ok" or piece.startswith("ok "):
            return True
    return False


def arm_command_ok(text):
    if not text:
        return False
    for prefix in ("CAMPING", "CAMSTART", "CAMSNAP", "CAMGET", "CAMFIND", "CAMSHAPE", "CAMTPL", "CAMCAL", "CAMJOB", "CAMREG", "CAMREPL", "CAMEXIT", "CAMEYES", "CAMREC", "CAMFILE", "CAMCOLOR", "CAMFACE", "CAMCLASS", "CAMCOIN", "M118 "):
        if text.startswith(prefix):
            return True
    return arm_reply_ok(text)


def note_arm(text):
    global linked
    if arm_command_ok(text):
        linked = True
    return linked


def is_linked():
    return linked


def beat():
    global beat_ms
    beat_ms = time.ticks_ms()


def clear_eyes():
    if not _led:
        return
    try:
        try:
            _led.init()
        except Exception:
            pass
        for i in range(50):
            try:
                _led.setColor(i, 0, 0, 0)
            except Exception:
                _led.set_color(i, 0, 0, 0)
        _led.show()
    except Exception:
        pass


def probe(uart):
    global linked
    try:
        while uart.any():
            uart.read(64)
        uart.write(b"M400\n")
        time.sleep_ms(250)
        linked = arm_reply_ok(uart.read(64) or b"")
    except Exception:
        linked = False
    if _menu:
        _menu.set_status(arm=linked)


def watchdog():
    misses = 0
    while True:
        time.sleep(2)
        if time.ticks_diff(time.ticks_ms(), beat_ms) < 6000:
            misses = 0
            continue
        misses += 1
        clear_eyes()
        if _menu:
            try:
                _menu.state["touch"] = False
                _menu._touch()
            except Exception:
                pass
        if misses >= 3:
            # Restart RobotDriver. Do not hand the camera to the stock menu.
            try:
                import machine
                machine.reset()
            except Exception:
                pass


def start(uart, menu, led):
    global _menu, _led, beat_ms
    _menu = menu
    _led = led
    beat_ms = time.ticks_ms()
    clear_eyes()
    probe(uart)
    try:
        import _thread
        _thread.start_new_thread(watchdog, ())
    except Exception:
        pass
