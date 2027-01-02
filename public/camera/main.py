# RobotDriver camera launcher.
# CanMV runs /flash/boot.py on a normal boot and starts this script.
# The phone can also start this script over the camera USB cable.
# A white LCD after launch is treated as a crash or LCD/sensor init failure.

def _say(text):
    msg = str(text).replace("\n", " ")[:90]
    try:
        print(msg)
    except Exception:
        pass
    try:
        from machine import UART
        repl = UART.repl_uart()
        repl.write((msg + "\n").encode())
    except Exception:
        pass
    try:
        from machine import UART
        from fpioa_manager import fm
        fm.register(6, fm.fpioa.UART1_TX, force=True)
        fm.register(7, fm.fpioa.UART1_RX, force=True)
        uart = UART(UART.UART1, 115200, 8, 1, 0, timeout=20, read_buf_len=256)
        uart.write(("M118 P0 " + msg + "\n").encode())
    except Exception:
        pass


def _close(handle):
    try:
        if handle:
            handle.close()
    except Exception:
        pass


def _write(path, text):
    f = None
    try:
        f = open(path, "w")
        f.write(text)
    except Exception:
        pass
    finally:
        _close(f)


def _exists(path):
    f = None
    try:
        f = open(path)
        return True
    except Exception:
        return False
    finally:
        _close(f)


def _led_fault():
    try:
        import led
        try:
            led.init()
        except Exception:
            pass
        for i in range(50):
            try:
                led.setColor(i, 150, 80, 0)
            except Exception:
                led.set_color(i, 150, 80, 0)
        led.show()
    except Exception:
        pass


def _fault(err):
    text = str(err).replace("\n", " ")
    _say("CAMERR " + text)
    try:
        import rd_heap
        rd_heap.log("launch-fault", text)
    except Exception:
        _write("/flash/rd_crash.txt", "launch-fault " + text[:120])
    try:
        import rd_lcd
        rd_lcd.error(text)
    except Exception:
        try:
            import lcd
            lcd.init()
            lcd.draw_string(16, 16, "Camera error")
            lcd.draw_string(16, 48, text[:28])
        except Exception:
            pass


def _start():
    import gc
    gc.collect()
    try:
        import rd_heap
        rd_heap.log("launch-boot")
    except Exception:
        pass
    _write("/flash/rd_auto_pending", "1")
    _say("RDCAM BOOT")
    try:
        import rd_lcd
        rd_lcd.lcd_on()
        rd_lcd.paint("RobotDriver", ("Starting",), "")
    except Exception as e:
        _say("CAMERR lcd " + str(e))
    if _exists("/flash/rd_safe"):
        import safe_main
        return
    import bridge


try:
    _start()
except Exception as e:
    try:
        import rd_heap
        rd_heap.log("launch-fail", e)
    except Exception:
        pass
    _led_fault()
    _fault(e)
