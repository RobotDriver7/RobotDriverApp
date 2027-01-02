# RobotDriver camera boot
# Stock HUENIT boot stays after this launcher and loads the camera first.
# A hardware timer waits until HUENIT home has loaded, then runs /flash/main.py.
# Stock boot can stay in the home loop, so this start does not wait for boot.py to return.
# Hold the unlabeled button for 2 seconds while the camera starts to keep
# stock HUENIT for that boot. The next power-on returns to RobotDriver.
# If the script is not running later, the arm relay can send CAMSTART.
_rd_key = None
_rd_timer = None
_rd_uart = None
_rd_buf = b""
_rd_waited = 0
_rd_held = 0
_rd_seen_up = False
_rd_phase = "wait"
_rd_stock = False

def _rd_close(handle):
    try:
        if handle:
            handle.close()
    except Exception:
        pass

def _rd_exists(path):
    handle = None
    try:
        handle = open(path)
        return True
    except Exception:
        return False
    finally:
        _rd_close(handle)

def _rd_remove(path):
    try:
        import os
        os.remove(path)
    except Exception:
        pass

def _rd_write(path, text):
    handle = None
    try:
        handle = open(path, "w")
        handle.write(text)
    except Exception:
        pass
    finally:
        _rd_close(handle)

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
    handle = None
    try:
        import gc
        gc.collect()
        _rd_log("launch-auto")
        _rd_write("/flash/rd_auto_pending", "1")
        handle = open("/flash/main.py")
        src = handle.read()
        _rd_close(handle)
        handle = None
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
    finally:
        _rd_close(handle)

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

def _rd_open_uart():
    global _rd_uart
    if _rd_uart:
        return _rd_uart
    try:
        from machine import UART
        from fpioa_manager import fm
        fm.register(6, fm.fpioa.UART1_TX, force=True)
        fm.register(7, fm.fpioa.UART1_RX, force=True)
        _rd_uart = UART(UART.UART1, 115200, 8, 1, 0, timeout=20, read_buf_len=256)
    except Exception as e:
        _rd_log("launch-auto-nouart", e)
        _rd_uart = None
    return _rd_uart

def _rd_stop_timer():
    global _rd_timer
    try:
        if _rd_timer:
            _rd_timer.stop()
    except Exception:
        pass

def _rd_keep_stock():
    global _rd_stock
    _rd_stock = True
    _rd_write("/flash/rd_session_stock", "1")
    _rd_log("launch-auto-button")
    _rd_stop_timer()

def _rd_try_start():
    if _rd_stock or _rd_exists("/flash/rd_session_stock"):
        return
    for _attempt in range(3):
        if _rd_exists("/flash/rd_auto_pending") and _attempt == 0:
            _rd_remove("/flash/rd_auto_pending")
            _rd_log("launch-auto-retry")
        started = _rd_start_main()
        # The bridge clears the pending flag when it is ready. If the script
        # then exits, wait for CAMSTART instead of starting it again at once.
        if started and not _rd_exists("/flash/rd_auto_pending"):
            return
        try:
            import time
            time.sleep(1)
        except Exception:
            pass

def _rd_tick(timer):
    global _rd_waited, _rd_held, _rd_seen_up, _rd_buf, _rd_phase
    if _rd_stock:
        return
    if _rd_phase == "wait":
        if _rd_button_down():
            # A key that is already down when the wait starts is not a hold.
            # Only a press after the key has been seen released can keep stock.
            if _rd_seen_up:
                _rd_held += 100
                if _rd_held >= 2000:
                    _rd_keep_stock()
                    return
        else:
            _rd_seen_up = True
            _rd_held = 0
        _rd_waited += 100
        if _rd_waited < 12000:
            return
        _rd_phase = "listen"
        _rd_try_start()
        return
    uart = _rd_open_uart()
    if not uart:
        return
    heard, _rd_buf = _rd_heard_start(uart, _rd_buf)
    if heard:
        _rd_log("launch-auto-relay")
        _rd_try_start()

def _rd_fallback_later():
    try:
        import time
        waited = 0
        held = 0
        seen_up = False
        while waited < 12000:
            if _rd_button_down():
                if seen_up:
                    held += 100
                    if held >= 2000:
                        _rd_keep_stock()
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
    _rd_try_start()
    uart = _rd_open_uart()
    buf = b""
    while uart:
        heard, buf = _rd_heard_start(uart, buf)
        if heard:
            _rd_log("launch-auto-relay")
            _rd_try_start()
        try:
            import time
            time.sleep_ms(50)
        except Exception:
            pass

def _rd_schedule():
    global _rd_timer
    if _rd_exists("/flash/rd_session_stock"):
        _rd_remove("/flash/rd_session_stock")
        _rd_log("launch-auto-stock")
        return
    if _rd_exists("/flash/rd_auto_pending"):
        # Last auto start did not reach ready. Retry on this boot.
        _rd_remove("/flash/rd_auto_pending")
        _rd_log("launch-auto-retry")
    try:
        from machine import Timer
        _rd_timer = Timer(Timer.TIMER0, Timer.CHANNEL0, mode=Timer.MODE_PERIODIC, period=100, callback=_rd_tick)
        _rd_log("launch-auto-armed")
        return
    except Exception as e:
        _rd_log("launch-auto-notimer", e)
    try:
        import _thread
        _thread.start_new_thread(_rd_fallback_later, ())
        _rd_log("launch-auto-armed")
    except Exception as e:
        # Stock home stays up only if neither the timer nor the thread can start.
        _rd_log("launch-auto-nothread", e)

_rd_schedule()
