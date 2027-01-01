# RobotDriver camera boot. The firmware runs this file at power-on, before main.py.
# Setup starts the script itself. No button press is required for the picture.
# To skip RobotDriver for one power-on, hold the unlabeled button while the camera starts.
# The next power-on returns to RobotDriver. Standby is not read here.
# A crash falls back to the saved stock boot.py.

SKIP_HOLD_MS = 1000


def _log(text):
    try:
        f = open("/flash/rd_boot.log", "w")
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


def _button_held():
    # Hold the unlabeled button while the camera starts to open the stock app once.
    # Only a named boot key is trusted. A guessed pin can skip RobotDriver on every boot.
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
        if key.value() != 0:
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
        _log("skip: unlabeled button held while the camera started")
        _run_stock()
        return "skip"
    try:
        import gc
        gc.collect()
        try:
            import rd_heap
            rd_heap.backup_freq_once()
            rd_heap.log("boot")
        except Exception:
            pass
        # Import compiles one module. Do not read bridge.py into one big string.
        import bridge
        return "bridge"
    except Exception as e:
        note = "stage boot import bridge: " + str(e)
        try:
            import rd_heap
            note = rd_heap.line("boot-fail") + " " + note
        except Exception:
            pass
        _crash(note)
        _run_stock()
        return "fallback"


launch()
