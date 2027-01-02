# Minimal RobotDriver safe mode.
# Draws the logo and answers CAMOK. No sensor and no vision.

def _ports():
    ports = []
    try:
        from machine import UART
        from fpioa_manager import fm
        fm.register(6, fm.fpioa.UART1_TX, force=True)
        fm.register(7, fm.fpioa.UART1_RX, force=True)
        ports.append(("arm", UART(UART.UART1, 115200, 8, 1, 0, timeout=20, read_buf_len=256)))
    except Exception:
        pass
    try:
        from machine import UART
        repl = UART.repl_uart()
        try:
            repl.init(115200, 8, None, 1, read_buf_len=256)
        except Exception:
            pass
        ports.append(("usb", repl))
    except Exception:
        pass
    return ports


def run():
    try:
        import gc
        gc.collect()
    except Exception:
        pass
    try:
        import rd_lcd
        rd_lcd.logo()
    except Exception as e:
        try:
            print("CAMERR " + str(e))
        except Exception:
            pass
    ports = _ports()

    def say(text):
        try:
            print(text)
        except Exception:
            pass
        for kind, port in ports:
            try:
                line = ("M118 P0 " + text + "\n") if kind == "arm" else (text + "\n")
                port.write(line.encode())
            except Exception:
                pass

    say("CAMOK")
    bufs = [b""] * len(ports)
    while True:
        for i, item in enumerate(ports):
            port = item[1]
            try:
                chunk = port.read()
            except Exception:
                chunk = None
            if not chunk:
                continue
            bufs[i] += chunk
            heard = bufs[i]
            if b"CAMOK" in heard or b"CAMPING" in heard or b"CAMSTART" in heard or b"CAMSAFE" in heard:
                say("CAMOK")
                bufs[i] = b""
            elif len(heard) > 80:
                bufs[i] = heard[-40:]
        try:
            import time
            time.sleep_ms(40)
        except Exception:
            pass


run()
