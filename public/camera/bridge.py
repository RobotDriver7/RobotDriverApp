# Huenit camera <-> PC bridge v4 (runs ON the camera; started by main.py when the camera's button is held, or from the REPL).
# Derived from ledicarus/huenit-control-center camera-bridge notes. MIT License, Copyright (c) 2026 Huenit Control Center contributors. See LICENSE-MIT.txt.
#
# Proven on hardware (2026-12-20): UART1 pins 6(TX)/7(RX) at 115200 reach the arm's Marlin.
#   camera -> PC :  "M118 P0 <text>"   (Marlin prints <text> on the arm's USB port, so the PC app sees it)
#   PC -> camera :  "M118 P0 <text>"   sent by the PC; Marlin also prints it on the camera's UART (to be verified by this bridge)
# Plain "M118 <text>" only goes back to whoever sent it, so the camera always uses the P0 form.
#
# Commands the camera understands (lines arriving from the arm):
#   CAMPING <x>   -> replies  CAMPONG <x> v4
#   CAMEYES <blue|green|orange>  -> sets eye colour, replies CAMACK eyes <name>
#   CAMFIND  -> CAMFOUND {json} with mat corners and the workpiece, or CAMERR <why>
#   CAMCAL   -> sample the green mat once and store LAB limits on /flash
#   CAMREG ox oy ang scale  -> store the mat-to-arm pose on /flash
#   CAMJOB BEGIN / CAMJOB P ... / CAMJOB D <base64> / CAMJOB END <sum16> / CAMJOB RUN / CAMJOB STOP
#   CAMSNAP <quality 1-100> [half]  -> CAMIMG <bytes> <chunks> <sum16> / CAMD <i> <base64> ... / CAMEND  (or CAMERR <why>)
#   CAMREC <0|1>  -> recording look (steady eyes + blinking red centre dots), replies CAMACK rec <n>
# The camera sends   CAMREADY v4 once, then  CAMALIVE <n>  every 3 s.
# CAMFIND keeps the picture on the camera and returns pixel coordinates only.
# CAMJOB RUN finds the workpiece, fits the uploaded design, and writes G-code to the arm UART.
# That camera-to-arm motion path matches stock robot.py. Bluetooth delivery of CAMJOB is unverified.
import time
from machine import UART
from fpioa_manager import fm
import led

BRIDGE_VERSION = 12
COLORS = {"blue": (0, 0, 120), "green": (0, 120, 0), "orange": (160, 60, 0)}
# LAB thresholds for the green PVC mat. Tune on the real camera if the mat is a different green.
GREEN_LAB = (15, 90, -80, -8, -25, 55)
WHITE_LAB = (70, 100, -25, 25, -25, 25)
OPEN = []
for k in (1, 2, 3):
    OPEN += [k, 20 + k, 5 * k, 5 * k + 4]
OPEN += [25 + p for p in OPEN]
SHUT = [10, 11, 12, 13, 14, 35, 36, 37, 38, 39]


def draw(c, shut, rec, dot):
    for i in range(50):
        led.setColor(i, 0, 0, 0)
    for i in (SHUT if shut else OPEN):
        led.setColor(i, c[0], c[1], c[2])
    if rec and dot:
        led.setColor(12, 160, 0, 0)
        led.setColor(37, 160, 0, 0)
    led.show()


fm.register(6, fm.fpioa.UART1_TX, force=True)
fm.register(7, fm.fpioa.UART1_RX, force=True)
u = UART(UART.UART1, 115200, 8, 1, 0, timeout=20, read_buf_len=2048)
led.init()
try:
    import menu
    menu.boot(u)
except Exception:
    menu = None


# Phone USB-C is the camera REPL serial. The arm UART is pins 6/7.
# The camera is on the phone or on the arm, never both. Replies go back on the port that asked.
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
    # one line at a time: Marlin answers "ok" on THIS port when it has taken the line (keeps its small RX buffer from overflowing)
    u.write(("M118 P0 " + text + "\n").encode())
    t = time.ticks_ms()
    got = b""
    while time.ticks_diff(time.ticks_ms(), t) < 500:
        d = u.read()
        if d:
            got += d
            if b"ok" in got:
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
        sensor.reset()
        sensor.set_pixformat(sensor.RGB565)
        # QQVGA is 160x120. A QVGA JPEG copy of about 136704 bytes does not fit
        # beside the menu canvas on the stock 768432-byte GC heap.
        sensor.set_framesize(getattr(sensor, "QQVGA", sensor.QVGA))
        sensor.run(1)
        sensor.set_vflip(1)
        sensor.set_hmirror(1)
        SENSOR_OK = True
        for _ in range(8):
            sensor.snapshot()                       # let exposure settle
        try:
            sensor.set_auto_gain(False)
            sensor.set_auto_whitebal(False)
            sensor.set_auto_exposure(False)
        except Exception:
            pass


def _jpeg_view(img):
    # Prefer a view. MaixPy 0.5.0 to_bytes() copies the whole JPEG onto the GC heap.
    try:
        return memoryview(img)
    except Exception:
        if hasattr(img, "to_bytes"):
            return img.to_bytes()
        return img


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
        sensor.set_framesize(getattr(sensor, "QQVGA", sensor.QVGA))
    except Exception:
        pass
    img = sensor.snapshot()
    # Capture is already QQVGA. Do not resize: resize allocates a second image.
    jpg = img.compress(quality=q)
    data = _jpeg_view(jpg)
    n = (len(data) + 44) // 45
    total = 0
    for b in data:
        total = (total + b) & 0xFFFF
    send_wait("CAMIMG %d %d %d" % (len(data), n, total))
    for i in range(n):
        piece = data[i * 45:(i + 1) * 45]
        c = ubinascii.b2a_base64(piece).strip().decode()
        send_wait("CAMD %d %s" % (i, c))
        piece = None
        c = None
    send_wait("CAMEND")
    data = None
    jpg = None
    img = None
    try:
        import gc
        gc.collect()
    except Exception:
        pass
    try:
        import os
        os.remove("/flash/rd_crash.txt")
    except Exception:
        pass



def find_work():
    import gc
    gc.collect()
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
    import rd_job
    return rd_job.run_job()




load_lab()
col = COLORS["green"]
rec = 0
lit = None
buf = b""
n = 0
t0 = time.ticks_ms()
last_beat = time.ticks_add(t0, -3000)
send("CAMREADY v%d" % BRIDGE_VERSION)
for port in usb_ports:
    reply_port = port
    send("CAMREADY v%d" % BRIDGE_VERSION)
reply_port = None
usb_bufs = [b"" for _ in usb_ports]
exit_to_repl = False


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
    return raw and (b"\x03" in raw)


while True:
    try:
        d = u.read()
        for index, port in enumerate(usb_ports):
            usb_d = port.read()
            if not usb_d:
                continue
            if want_repl(usb_d):
                reply_port = port
                send("CAMACK repl")
                reply_port = None
                exit_to_repl = True
                break
            usb_bufs[index] += usb_d
            if len(usb_bufs[index]) > 1024:
                usb_bufs[index] = usb_bufs[index][-512:]
            while b"\n" in usb_bufs[index]:
                usb_line, usb_bufs[index] = usb_bufs[index].split(b"\n", 1)
                try:
                    usb_text = usb_line.decode().strip()
                except Exception:
                    usb_text = ""
                if usb_text:
                    reply_port = port
                    if usb_text.startswith("CAMREPL") or usb_text.startswith("CAMEXIT"):
                        send("CAMACK repl")
                        exit_to_repl = True
                    elif usb_text.startswith("CAMPING"):
                        token = usb_text[7:].strip() or "1"
                        send(pong_line(token))
                    elif usb_text.startswith("CAMLOG"):
                        text = ""
                        for path in ("/flash/rd_crash.txt", "/flash/rd_boot.log"):
                            try:
                                f = open(path)
                                text += path + " " + f.read()[:120] + " | "
                                f.close()
                            except Exception:
                                pass
                        send("CAMLOG " + (text or "none").replace("\n", " ")[:160])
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
        if d:
            reply_port = None
            buf += d
            if len(buf) > 1024:
                buf = buf[-512:]
        while b"\n" in buf:
            line, buf = buf.split(b"\n", 1)
            try:
                s = line.decode().strip()
            except Exception:
                continue
            if s.startswith("M118 "):
                s = s.split(" ", 2)[-1] if s.startswith("M118 P") else s[5:].strip()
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
                buf = b""
            elif s.startswith("CAMCAL"):
                try:
                    calibrate_lab()
                except Exception as e:
                    send("CAMERR " + str(e)[:40].replace(" ", "_"))
                buf = b""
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
                buf = b""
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
                buf = b""
            elif s.startswith("CAMREPL") or s.startswith("CAMEXIT"):
                send("CAMACK repl")
                exit_to_repl = True
            elif s.startswith("CAMPING"):
                token = s[7:].strip() or "1"
                send(pong_line(token))
        now = time.ticks_ms()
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
        if want != lit:
            draw(col, want[1], rec, want[3])
            lit = want
        if menu:
            if menu.state.get("status") not in ("Capturing", "Failed"):
                menu.set_mode("Ready")
            menu.set_status(model="Bridge" if rec else "")
            menu.tick()
        if exit_to_repl:
            break
    except Exception as e:
        try:
            f = open("/flash/rd_crash.txt", "w")
            f.write(str(e))
            f.close()
        except Exception:
            pass
        if menu:
            try:
                menu.show_error(e)
            except Exception:
                pass
        # Stay on the USB link after the error screen. CAMPING, CAMLOG,
        # CAMSNAP, and CAMREPL still have to be read.
        try:
            for index, port in enumerate(usb_ports):
                usb_d = port.read()
                if not usb_d:
                    continue
                if want_repl(usb_d) or b"CAMREPL" in usb_d or b"CAMEXIT" in usb_d:
                    reply_port = port
                    send("CAMACK repl")
                    reply_port = None
                    exit_to_repl = True
                    break
                usb_bufs[index] += usb_d
                if b"CAMPING" in usb_bufs[index]:
                    reply_port = port
                    send(pong_line("1"))
                    reply_port = None
                    usb_bufs[index] = b""
                elif b"CAMLOG" in usb_bufs[index]:
                    reply_port = port
                    send("CAMLOG " + (crash_text() or "none")[:160])
                    reply_port = None
                    usb_bufs[index] = b""
        except Exception:
            pass
        if exit_to_repl:
            break
        time.sleep(0.2)
    time.sleep_ms(20)
