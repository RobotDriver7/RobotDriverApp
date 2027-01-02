# RobotDriver camera boot
# Stock HUENIT boot stays after this launcher and loads the home screen first.
# This launcher returns at once, waits 12 seconds, and runs /flash/main.py.
# The wait runs on a thread. MaixPy keeps that thread only while the main
# script is still running, so stock boot must return into HUENIT home.
# Arm power is enough. No phone and no button press are required.
# If the script is not running later, the arm relay can send CAMSTART.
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
    except Exception as e:
        _rd_log("launch-auto-fail", e)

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
        time.sleep(12)
    except Exception:
        pass
    if _rd_exists("/flash/rd_session_stock"):
        return
    _rd_start_main()
    # A running bridge does not return. If it did not become ready, wait for CAMSTART.
    if _rd_exists("/flash/rd_auto_pending"):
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
