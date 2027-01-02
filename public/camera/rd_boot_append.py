# RobotDriver camera boot
# Stock HUENIT boot stays after this launcher and loads the camera first.
# After HUENIT home has loaded, this launcher runs /flash/main.py.
# Arm power is enough. No phone and no button press are required.
# Hold the unlabeled button for 2 seconds while the camera starts to keep
# stock HUENIT for that boot. The next power-on returns to RobotDriver.
# If the script is not running later, the arm relay can send CAMSTART.
_rd_key = None

def _rd_exists(path):
    try:
        f = open(path)
        f.close()
        return True
    except Exception:
        return False

def _rd_remove(path):
    try:
        import os
        os.remove(path)
    except Exception:
        pass

def _rd_write(path, text):
    try:
        f = open(path, "w")
        f.write(text)
        f.close()
    except Exception:
        pass

def _rd_log(stage, extra=""):
    try:
        import rd_heap
        rd_heap.log(stage, extra)
    except Exception:
        pass

def _rd_button_down():
    global _rd_key
    try:
        if _rd_key is None:
            from Maix import GPIO
            from fpioa_manager import fm
            from board import board_info
            fm.register(board_info.BOOT_KEY, fm.fpioa.GPIOHS0)
            _rd_key = GPIO(GPIO.GPIOHS0, GPIO.IN, GPIO.PULL_UP)
        return _rd_key.value() == 0
    except Exception:
        return False

def _rd_start_main():
    try:
        import gc
        gc.collect()
        _rd_log("launch-auto")
        _rd_write("/flash/rd_auto_pending", "1")
        f = open("/flash/main.py")
        src = f.read()
        f.close()
        exec(src)
        return True
    except Exception as e:
        _rd_log("launch-auto-fail", e)
        try:
            print("CAMERR " + str(e))
        except Exception:
            pass
        try:
            import rd_lcd
            rd_lcd.error(e)
        except Exception:
            pass
        return False

def _rd_heard_start(uart, buf):
    try:
        chunk = uart.read()
    except Exception:
        chunk = None
    if chunk:
        buf += chunk
    if b"CAMSTART" in buf:
        try:
            uart.write(b"M118 P0 CAMSTART OK\n")
        except Exception:
            pass
        return True, b""
    if len(buf) > 180:
        buf = buf[-80:]
    return False, buf

def _rd_listen():
    uart = None
    buf = b""
    try:
        from machine import UART
        from fpioa_manager import fm
        fm.register(6, fm.fpioa.UART1_TX, force=True)
        fm.register(7, fm.fpioa.UART1_RX, force=True)
        uart = UART(UART.UART1, 115200, 8, 1, 0, timeout=20, read_buf_len=256)
    except Exception as e:
        _rd_log("launch-auto-nouart", e)
    while uart:
        heard, buf = _rd_heard_start(uart, buf)
        if heard:
            _rd_log("launch-auto-relay")
            _rd_start_main()
        try:
            import time
            time.sleep_ms(50)
        except Exception:
            pass

def _rd_later():
    try:
        import time
        waited = 0
        held = 0
        seen_up = False
        while waited < 12000:
            if _rd_button_down():
                # A key that is already down when the wait starts is not a hold.
                # Only a press after the key has been seen released can keep stock.
                if seen_up:
                    held += 100
                    if held >= 2000:
                        _rd_write("/flash/rd_session_stock", "1")
                        _rd_log("launch-auto-button")
                        return
            else:
                seen_up = True
                held = 0
            time.sleep_ms(100)
            waited += 100
    except Exception:
        try:
            import time
            time.sleep(12)
        except Exception:
            pass
    if _rd_exists("/flash/rd_session_stock"):
        return
    for _attempt in range(3):
        if _rd_exists("/flash/rd_auto_pending") and _attempt == 0:
            _rd_remove("/flash/rd_auto_pending")
            _rd_log("launch-auto-retry")
        started = _rd_start_main()
        # The bridge clears the pending flag when it is ready. If the script
        # then exits, wait for CAMSTART instead of starting it again at once.
        if started and not _rd_exists("/flash/rd_auto_pending"):
            break
        try:
            import time
            time.sleep(1)
        except Exception:
            pass
    _rd_listen()

def _rd_schedule():
    if _rd_exists("/flash/rd_session_stock"):
        _rd_remove("/flash/rd_session_stock")
        _rd_log("launch-auto-stock")
        return
    if _rd_exists("/flash/rd_auto_pending"):
        # Last auto start did not reach ready. Retry on this boot.
        _rd_remove("/flash/rd_auto_pending")
        _rd_log("launch-auto-retry")
    try:
        import _thread
        _thread.start_new_thread(_rd_later, ())
        _rd_log("launch-auto-armed")
    except Exception as e:
        # Stock home stays up only if the launcher thread cannot start.
        _rd_log("launch-auto-nothread", e)

_rd_schedule()
