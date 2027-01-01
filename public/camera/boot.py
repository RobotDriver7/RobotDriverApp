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


def _button_held():
    try:
        from Maix import GPIO
        from fpioa_manager import fm
        import time
        pin = 16
        try:
            from board import board_info
            info = board_info()
            if hasattr(info, "BOOT_KEY"):
                pin = info.BOOT_KEY
        except Exception:
            pass
        fm.register(pin, fm.fpioa.GPIOHS0, force=True)
        key = GPIO(GPIO.GPIOHS0, GPIO.IN, GPIO.PULL_UP)
        if key.value() != 0:
            return False
        time.sleep_ms(SKIP_HOLD_MS)
        return key.value() == 0
    except Exception:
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
        _log("bridge failed: " + str(e))
        _run_stock()
        return "fallback"


launch()
