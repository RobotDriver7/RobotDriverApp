# Bridge UART1 6/7 115200.
import time
from machine import UART
from fpioa_manager import fm
import led

BRIDGE_VERSION = 23
COLORS = {"blue": (0, 0, 120), "green": (0, 120, 0), "orange": (160, 60, 0)}
GREEN_LAB = (15, 90, -80, -8, -25, 55)
WHITE_LAB = (70, 100, -25, 25, -25, 25)
OPEN = []
for k in (1, 2, 3):
    OPEN += [k, 20 + k, 5 * k, 5 * k + 4]
OPEN += [25 + p for p in OPEN]
SHUT = [10, 11, 12, 13, 14, 35, 36, 37, 38, 39]


def draw(c, shut, rec, dot, scale=1):
    for i in range(50):
        led.setColor(i, 0, 0, 0)
    for i in (SHUT if shut else OPEN):
        led.setColor(i, int(c[0] * scale), int(c[1] * scale), int(c[2] * scale))
    if rec and dot:
        led.setColor(12, int(160 * scale), 0, 0)
        led.setColor(37, int(160 * scale), 0, 0)
    led.show()


fm.register(6, fm.fpioa.UART1_TX, force=True)
fm.register(7, fm.fpioa.UART1_RX, force=True)
u = UART(UART.UART1, 115200, 8, 1, 0, timeout=20, read_buf_len=2048)
led.init()
try:
    import gc
    gc.collect()
    import rd_heap
    rd_heap.log("bridge")
    import menu
    menu.boot(u)
    rd_heap.log("menu")
except Exception as e:
    menu = None
    try:
        import rd_heap
        rd_heap.log("import-menu", e)
    except Exception:
        try:
            f = open("/flash/rd_crash.txt", "w")
            f.write("import menu: " + str(e))
            f.close()
        except Exception:
            pass


usb_ports = []
reply_port = None
try:
    repl = UART.repl_uart()
    try:
        repl.init(115200, 8, None, 1, read_buf_len=2048)
    except Exception:
        pass
    usb_ports.append(repl)
except Exception:
    pass
try:
    fm.register(4, fm.fpioa.UART2_TX, force=True)
    fm.register(5, fm.fpioa.UART2_RX, force=True)
    usb_ports.append(UART(UART.UART2, 115200, 8, 0, 0, timeout=20, read_buf_len=2048))
except Exception:
    pass
usb = usb_ports[0] if usb_ports else None


def send(text):
    if reply_port:
        reply_port.write((text + "\n").encode())
        return
    u.write(("M118 P0 " + text + "\n").encode())


def send_wait(text):
    # USB replies do not wait for the arm. Arm replies wait for Marlin ok.
    if reply_port:
        reply_port.write((text + "\n").encode())
        time.sleep_ms(8)
        return True
    # Marlin ok on this port keeps the RX buffer from overflowing.
    u.write(("M118 P0 " + text + "\n").encode())
    t = time.ticks_ms()
    got = bytearray(64)
    n = 0
    while time.ticks_diff(time.ticks_ms(), t) < 500:
        d = u.read(32)
        if d:
            for b in d:
                if n < 64:
                    got[n] = b
                    n += 1
            if b"ok" in got[:n]:
                return True
    return False


SENSOR_OK = False


def ensure_sensor():
    global SENSOR_OK
    import sensor
    if not SENSOR_OK:
        if menu and menu.state.get("sensor"):
            SENSOR_OK = True
            return
        # RGB565 QVGA. MaixPy sensor.reset() takes only freq.
        sensor.reset()
        sensor.set_pixformat(sensor.RGB565)
        sensor.set_framesize(sensor.QVGA)
        try:
            sensor.set_windowing((320, 240))
        except Exception:
            pass
        sensor.run(1)
        sensor.set_vflip(1)
        sensor.set_hmirror(1)
        SENSOR_OK = True
        for _ in range(8):
            sensor.snapshot()                       # let exposure settle
        try:
            import rd_heap
            rd_heap.log("sensor")
        except Exception:
            pass
        try:
            sensor.set_auto_gain(False)
            sensor.set_auto_whitebal(False)
            sensor.set_auto_exposure(False)
        except Exception:
            pass


def _save_jpeg(img, quality):
    # save() writes the JPEG to flash.
    img.compress(quality=quality)
    img.save("/flash/rd.jpg")
    img = None


def _jpeg_size():
    f = open("/flash/rd.jpg", "rb")
    f.seek(0, 2)
    n = f.tell()
    f.close()
    return n


def snap(q, half):
    import sensor, ubinascii
    if menu:
        try:
            menu.release_for_capture()
        except Exception:
            pass
    try:
        import gc
        gc.collect()
    except Exception:
        pass
    ensure_sensor()
    try:
        import rd_heap
        rd_heap.log("snap")
    except Exception:
        pass
    img = sensor.snapshot()
    _save_jpeg(img, q)
    img = None
    size = _jpeg_size()
    n = (size + 44) // 45
    total = 0
    f = open("/flash/rd.jpg", "rb")
    while True:
        piece = f.read(45)
        if not piece:
            break
        for b in piece:
            total = (total + b) & 0xFFFF
        piece = None
    f.close()
    send_wait("CAMIMG %d %d %d" % (size, n, total))
    f = open("/flash/rd.jpg", "rb")
    for i in range(n):
        piece = f.read(45)
        c = ubinascii.b2a_base64(piece).strip().decode()
        send_wait("CAMD %d %s" % (i, c))
        piece = None
        c = None
    f.close()
    send_wait("CAMEND")
    try:
        import gc
        gc.collect()
    except Exception:
        pass
    try:
        import rd_heap
        rd_heap.log("snap-done")
    except Exception:
        pass



def find_work():
    import gc
    gc.collect()
    try:
        import rd_heap
        rd_heap.log("find")
    except Exception:
        pass
    import rd_find
    return rd_find.find_work()


def load_lab():
    import rd_find
    return rd_find.load_lab()


def save_reg(ox, oy, ang, scale):
    import rd_find
    return rd_find.save_reg(ox, oy, ang, scale)


def load_reg():
    import rd_find
    return rd_find.load_reg()


def sample_lab():
    import rd_find
    return rd_find.sample_lab()


def calibrate_lab():
    import rd_find
    return rd_find.calibrate_lab()


JOB = {"chunks": [], "params": None, "design": None, "stop": False, "laser": False, "last": 0}


def _laser_off():
    import rd_job
    return rd_job._laser_off()


def assemble_job(expected):
    import rd_job
    return rd_job.assemble_job(expected)


def run_job():
    import gc
    gc.collect()
    try:
        import rd_heap
        rd_heap.log("job")
    except Exception:
        pass
    import rd_job
    return rd_job.run_job()




load_lab()
col = COLORS["green"]
rec = 0
lit = None
import rd_uart
arm_ring = rd_uart.Ring()
usb_rings = [rd_uart.Ring() for _ in usb_ports]
n = 0
t0 = time.ticks_ms()
last_beat = time.ticks_add(t0, -3000)
send("CAMREADY v%d" % BRIDGE_VERSION)
for port in usb_ports:
    reply_port = port
    send("CAMREADY v%d" % BRIDGE_VERSION)
    send("RDCAM READY v%d" % BRIDGE_VERSION)
reply_port = None
exit_to_repl = False
banner_on = True
last_banner = t0
phone_seen_ms = 0
try:
    import rd_link
    rd_link.start(u, menu, led)
except Exception:
    pass


def crash_text():
    try:
        f = open("/flash/rd_crash.txt")
        text = f.read().replace("\n", " ").strip()
        f.close()
        return text
    except Exception:
        return ""


def pong_line(token):
    note = crash_text()
    if note:
        return "CAMPONG " + token + " v%d ERR %s" % (BRIDGE_VERSION, note[:70])
    return "CAMPONG " + token + " v%d" % BRIDGE_VERSION


def want_repl(raw):
    if not raw:
        return False
    for b in raw:
        if b == 3:
            return True
    return False


try:
    import os
    os.remove("/flash/rd_auto_pending")
except Exception:
    pass

while True:
    try:
        arm_chunk = rd_uart.read_chunk(u, arm_ring.scratch)
        if arm_chunk:
            arm_ring.push(arm_chunk)
        for index, port in enumerate(usb_ports):
            usb_d = rd_uart.read_chunk(port, usb_rings[index].scratch)
            if not usb_d:
                continue
            if want_repl(usb_d):
                reply_port = port
                send("CAMACK repl")
                reply_port = None
                exit_to_repl = True
                break
            usb_rings[index].push(usb_d)
            while True:
                usb_line = usb_rings[index].pop_line()
                if usb_line is None:
                    break
                try:
                    usb_text = usb_line.decode().strip()
                except Exception:
                    usb_text = ""
                if usb_text:
                    reply_port = port
                    phone_seen_ms = time.ticks_ms()
                    if menu:
                        menu.note_activity()
                    if usb_text.startswith("CAMREPL") or usb_text.startswith("CAMEXIT") or usb_text.startswith("CAMPING") or usb_text.startswith("CAM"):
                        banner_on = False
                    if usb_text.startswith("CAMREPL") or usb_text.startswith("CAMEXIT"):
                        send("CAMACK repl")
                        exit_to_repl = True
                    elif usb_text.startswith("CAMPING"):
                        token = usb_text[7:].strip() or "1"
                        send(pong_line(token))
                    elif usb_text.startswith("CAMSTART"):
                        send("CAMREADY v%d" % BRIDGE_VERSION)
                    elif usb_text.startswith("CAMFILE Z"):
                        send("CAMFILE OK Z")
                        import machine
                        machine.reset()
                    elif usb_text.startswith("CAMFILE"):
                        import rd_file
                        send(rd_file.handle(usb_text))
                    elif usb_text.startswith("CAMLOG"):
                        text = ""
                        for path in ("/flash/rd_crash.txt", "/flash/rd_boot.log"):
                            try:
                                f = open(path)
                                text += path + " " + f.read()[:360] + " | "
                                f.close()
                            except Exception:
                                pass
                        send("CAMLOG " + (text or "none").replace("\n", " ")[:400])
                    elif usb_text.startswith("CAMCOUNT"):
                        try:
                            if menu:
                                menu.show_countdown(3)
                        except Exception:
                            pass
                        send("CAMACK count")
                    elif usb_text.startswith("CAMSNAP"):
                        try:
                            if menu:
                                menu.set_mode("Capturing")
                                menu.tick()
                            parts = usb_text.split()
                            q = int(parts[1]) if len(parts) > 1 else 25
                            snap(max(1, min(40, q)), True)
                            if menu:
                                menu.set_mode("Ready")
                        except Exception as e:
                            if menu:
                                menu.set_mode("Failed")
                            send("CAMERR " + str(e)[:40].replace(" ", "_"))
                    reply_port = None
        while True:
            line = arm_ring.pop_line()
            if line is None:
                break
            reply_port = None
            try:
                s = line.decode().strip()
            except Exception:
                continue
            if s.startswith("M118 "):
                s = s.split(" ", 2)[-1] if s.startswith("M118 P") else s[5:].strip()
            if rd_link.note_arm(s) and menu:
                menu.set_status(arm=True)
            if menu:
                menu.note_activity()
            if s.startswith("CAMEYES "):
                name = s[8:].strip()
                if name in COLORS:
                    col = COLORS[name]
                    lit = None
                    send("CAMACK eyes " + name)
            elif s.startswith("CAMREC "):
                rec = 1 if s[7:8] == "1" else 0
                lit = None
                send("CAMACK rec %d" % rec)
            elif s.startswith("CAMTPL") or s.startswith("CAMSHAPE"):
                import rd_find
                rd_find.handle_shape_command(s, send, sample_lab)
                arm_ring.clear()
            elif s.startswith("CAMFIND"):
                try:
                    find_work()
                except Exception:
                    try:
                        # On-device fallback: sample the mat colour, then look again.
                        sample_lab()
                        find_work()
                    except Exception as e:
                        send("CAMERR " + str(e)[:40].replace(" ", "_"))
                arm_ring.clear()
            elif s.startswith("CAMCAL"):
                try:
                    calibrate_lab()
                except Exception as e:
                    send("CAMERR " + str(e)[:40].replace(" ", "_"))
                arm_ring.clear()
            elif s.startswith("CAMREG "):
                try:
                    parts = s.split()
                    save_reg(float(parts[1]), float(parts[2]), float(parts[3]), float(parts[4]))
                    send("CAMACK reg")
                except Exception as e:
                    send("CAMERR " + str(e)[:40].replace(" ", "_"))
            elif s.startswith("CAMJOB"):
                try:
                    parts = s.split()
                    op = parts[1] if len(parts) > 1 else ""
                    if op == "BEGIN":
                        JOB["chunks"] = []
                        JOB["design"] = None
                        JOB["stop"] = False
                        send("CAMACK job")
                    elif op == "P" and len(parts) >= 6:
                        JOB["params"] = {
                            "s": int(parts[2][1:]),
                            "f": int(parts[3][1:]),
                            "z": float(parts[4][1:]),
                            "m": float(parts[5][1:]),
                            "d": int(parts[6][1:]) if len(parts) > 6 else 5,
                        }
                    elif op == "D" and len(parts) > 2:
                        JOB["chunks"].append(parts[2])
                    elif op == "END" and len(parts) > 2:
                        JOB["design"] = assemble_job(int(parts[2]))
                        if not JOB["design"]:
                            send("CAMERR job_crc")
                    elif op == "STOP":
                        JOB["stop"] = True
                        _laser_off()
                        send("CAMJOB STOPPED")
                    elif op == "RUN":
                        run_job()
                except Exception as e:
                    try:
                        _laser_off()
                    except Exception:
                        pass
                    send("CAMERR " + str(e)[:40].replace(" ", "_"))
                arm_ring.clear()
            elif s.startswith("CAMSNAP") or s.startswith("M118 P0 CAMSNAP") or s.startswith("M118 CAMSNAP"):
                try:
                    if menu:
                        menu.set_mode("Capturing")
                        menu.tick()
                    parts = s.split()
                    q = int(parts[1]) if len(parts) > 1 else 35
                    snap(max(1, min(40, q)), True)
                    if menu:
                        menu.set_mode("Ready")
                except Exception as e:
                    if menu:
                        menu.set_mode("Failed")
                    send("CAMERR " + str(e)[:40].replace(" ", "_"))
                arm_ring.clear()
            elif s.startswith("CAMGET"):
                try:
                    import ubinascii
                    i = int(s.split()[1])
                    f = open("/flash/rd.jpg", "rb")
                    f.seek(i * 45)
                    piece = f.read(45)
                    f.close()
                    send_wait("CAMD %d %s" % (i, ubinascii.b2a_base64(piece).strip().decode()))
                except Exception:
                    send("CAMERR get")
                arm_ring.clear()
            elif s.startswith("CAMREPL") or s.startswith("CAMEXIT"):
                send("CAMACK repl")
                exit_to_repl = True
            elif s.startswith("CAMFILE Z"):
                send("CAMFILE OK Z")
                import machine
                machine.reset()
            elif s.startswith("CAMFILE"):
                import rd_file
                send(rd_file.handle(s))
            elif s.startswith("CAMPING"):
                token = s[7:].strip() or "1"
                send(pong_line(token))
            elif s.startswith("CAMSTART"):
                send("CAMREADY v%d" % BRIDGE_VERSION)
        now = time.ticks_ms()
        rd_link.beat()
        if time.ticks_diff(now, last_banner) >= 1000:
            banner_on = True
            last_banner = now
            for port in usb_ports:
                reply_port = port
                send("RDCAM READY v%d" % BRIDGE_VERSION)
            reply_port = None
        if time.ticks_diff(now, last_beat) >= 3000:
            last_beat = now
            n += 1
            reply_port = None
            send("CAMALIVE %d" % n)
            for port in usb_ports:
                reply_port = port
                send("CAMALIVE %d" % n)
            reply_port = None
        ph = time.ticks_diff(now, t0) % 3000
        closed = ph >= 2400
        want = (col, closed and not rec, rec, not closed)
        idle = menu.idle_ms() if menu else 0
        scale = 0.2 if idle >= 30000 else 1
        shown = (want, scale)
        if shown != lit:
            draw(col, want[1], rec, want[3], scale)
            lit = shown
        if menu:
            if menu.state.get("status") not in ("Capturing", "Failed"):
                menu.set_mode("Ready")
            phone_age = time.ticks_diff(now, phone_seen_ms) if phone_seen_ms else 999999
            phone_on = bool(phone_seen_ms) and phone_age < 6000
            seen = "never" if not phone_seen_ms else ("%d s ago" % (phone_age // 1000))
            menu.set_status(phone=phone_on, phone_seen=seen, model="Bridge" if rec else "", version="v%d" % BRIDGE_VERSION, arm=rd_link.is_linked())
            menu.tick()
        try:
            import gc
            gc.collect()
        except Exception:
            pass
        if exit_to_repl:
            break
    except Exception as e:
        try:
            import rd_heap
            rd_heap.log("bridge-loop", e)
        except Exception:
            try:
                f = open("/flash/rd_crash.txt", "w")
                f.write(str(e))
                f.close()
            except Exception:
                pass
        if menu:
            try:
                menu.show_error(e, "bridge loop")
            except Exception:
                pass
        # Keep reading CAMPING, CAMLOG, CAMSNAP, and CAMREPL after an error.
        try:
            for index, port in enumerate(usb_ports):
                usb_d = rd_uart.read_chunk(port, usb_rings[index].scratch)
                if not usb_d:
                    continue
                if want_repl(usb_d) or b"CAMREPL" in usb_d or b"CAMEXIT" in usb_d:
                    reply_port = port
                    send("CAMACK repl")
                    reply_port = None
                    exit_to_repl = True
                    break
                usb_rings[index].push(usb_d)
                usb_line = usb_rings[index].pop_line()
                if usb_line is None:
                    continue
                if b"CAMPING" in usb_line:
                    phone_seen_ms = time.ticks_ms()
                    reply_port = port
                    send(pong_line("1"))
                    reply_port = None
                    usb_rings[index].clear()
                elif b"CAMLOG" in usb_line:
                    reply_port = port
                    send("CAMLOG " + (crash_text() or "none")[:400])
                    reply_port = None
                    usb_rings[index].clear()
        except Exception:
            pass
        if exit_to_repl:
            break
        time.sleep(0.2)
    time.sleep_ms(20)
