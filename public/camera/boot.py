# RobotDriver camera boot. The firmware runs this file at power-on, before main.py.
# Hold the unlabeled button during power-on to skip this launcher and run the saved stock boot.py.
# Any crash falls back to that stock boot.py so the HUENIT app or the REPL stays reachable.
# Standby stays the power/reset button and is not read here.

SKIP_HOLD_MS = 400


def _log(text):
    try:
        f = open("/flash/rd_boot.log", "w")
        f.write(text)
        f.close()
    except Exception:
        try:
            f = open("rd_boot.log", "w")
            f.write(text)
            f.close()
        except Exception:
            pass


def _crash(text):
    _log(text)
    try:
        f = open("/flash/rd_crash.txt", "w")
        f.write(text)
        f.close()
    except Exception:
        pass
    try:
        import lcd
        import image
        lcd.init()
        img = image.Image(size=(320, 240))
        img.draw_rectangle(0, 0, 320, 240, color=(28, 32, 40), fill=True)
        img.draw_string(20, 8, "RobotDriver stopped", color=(220, 90, 70), scale=1)
        img.draw_string(20, 32, str(text)[:32], color=(244, 241, 234), scale=1)
        lcd.display(img)
    except Exception:
        pass


def _button_held():
    # Only trust a named boot key. A guessed pin that reads low would skip
    # RobotDriver on every power-on and open the stock HUENIT app.
    try:
        from board import board_info
        info = board_info()
        if not hasattr(info, "BOOT_KEY"):
            _log("skip check: no BOOT_KEY")
            return False
        pin = info.BOOT_KEY
        from Maix import GPIO
        from fpioa_manager import fm
        import time
        fm.register(pin, fm.fpioa.GPIOHS0, force=True)
        key = GPIO(GPIO.GPIOHS0, GPIO.IN, GPIO.PULL_UP)
        first = key.value()
        _log("boot key %d" % first)
        if first != 0:
            return False
        time.sleep_ms(SKIP_HOLD_MS)
        return key.value() == 0
    except Exception as e:
        _log("skip check failed: " + str(e))
        return False


def _run_stock():
    for path in ("/flash/rd_original_boot.py", "rd_original_boot.py"):
        try:
            f = open(path)
            src = f.read()
            f.close()
            if src.strip():
                exec(src)
                return True
        except Exception as e:
            _log("stock boot failed: " + str(e))
    return False


def _session_stock():
    # HUENIT home writes this flag, then resets once. Delete it before stock starts
    # so the next power-on returns to RobotDriver even if this session never comes back.
    for path in ("/flash/rd_session_stock", "rd_session_stock"):
        try:
            f = open(path)
            f.close()
        except Exception:
            continue
        try:
            import os
            os.remove(path)
        except Exception:
            pass
        _log("session: HUENIT home for this boot only")
        return True
    return False


def launch():
    if _session_stock():
        _run_stock()
        return "session"
    if _button_held():
        _log("skip: unlabeled button held at power-on")
        _run_stock()
        return "skip"
    try:
        f = open("/flash/bridge.py")
        src = f.read()
        f.close()
        exec(src)
        return "bridge"
    except Exception as e:
        _crash("bridge failed: " + str(e))
        _run_stock()
        return "fallback"


launch()
