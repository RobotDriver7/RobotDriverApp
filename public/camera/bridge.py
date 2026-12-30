# Huenit camera <-> PC bridge v1 (runs ON the camera; started by main.py when the camera's button is held at the stock screen).
#
# Proven on hardware (2026-12-20): UART1 pins 6(TX)/7(RX) at 115200 reach the arm's Marlin.
#   camera -> PC :  "M118 P0 <text>"   (Marlin prints <text> on the arm's USB port, so the PC app sees it)
#   PC -> camera :  "M118 P0 <text>"   sent by the PC; Marlin also prints it on the camera's UART (to be verified by this bridge)
# Plain "M118 <text>" only goes back to whoever sent it, so the camera always uses the P0 form.
#
# Commands the camera understands (lines arriving from the arm):
#   CAMPING <x>   -> replies  CAMPONG <x>
#   CAMEYES <blue|green|orange>  -> sets eye colour, replies CAMACK eyes <name>
#   CAMSNAP <quality 1-100> [half]  -> CAMIMG <bytes> <chunks> <sum16> / CAMD <i> <base64> ... / CAMEND  (or CAMERR <why>)
#   CAMREC <0|1>  -> recording look (steady eyes + blinking red centre dots), replies CAMACK rec <n>
# The camera sends   CAMREADY once, then  CAMALIVE <n>  every 3 s.
import time
from machine import UART
from fpioa_manager import fm
import led

COLORS = {"blue": (0, 0, 120), "green": (0, 120, 0), "orange": (160, 60, 0)}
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


def send(text):
    u.write(("M118 P0 " + text + "\n").encode())


def send_wait(text):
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


def snap(q, half):
    global SENSOR_OK
    import sensor, ubinascii
    if not SENSOR_OK:
        sensor.reset()
        sensor.set_pixformat(sensor.RGB565)
        sensor.set_framesize(sensor.QVGA)
        sensor.set_windowing((320, 240))
        sensor.run(1)
        sensor.set_vflip(1)
        sensor.set_hmirror(1)
        SENSOR_OK = True
        for _ in range(8):
            sensor.snapshot()                       # let exposure settle
    img = sensor.snapshot()
    if half:
        try:
            img = img.resize(160, 120)
        except Exception:
            pass
    data = img.compress(quality=q).to_bytes()
    n = (len(data) + 44) // 45
    send_wait("CAMIMG %d %d %d" % (len(data), n, sum(data) & 0xFFFF))
    for i in range(n):
        c = ubinascii.b2a_base64(data[i * 45:(i + 1) * 45]).strip().decode()
        send_wait("CAMD %d %s" % (i, c))
    send_wait("CAMEND")


col = COLORS["green"]
rec = 0
lit = None
buf = b""
n = 0
t0 = time.ticks_ms()
last_beat = time.ticks_add(t0, -3000)
send("CAMREADY")
while True:
    try:
        d = u.read()
        if d:
            buf += d
            if len(buf) > 1024:
                buf = buf[-512:]
        while b"\n" in buf:
            line, buf = buf.split(b"\n", 1)
            try:
                s = line.decode().strip()
            except Exception:
                continue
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
            elif s.startswith("CAMSNAP"):
                try:
                    parts = s.split()
                    q = int(parts[1]) if len(parts) > 1 else 35
                    snap(max(1, min(100, q)), len(parts) > 2 and parts[2] == "half")
                except Exception as e:
                    send("CAMERR " + str(e)[:40].replace(" ", "_"))
                buf = b""
            elif s.startswith("CAMPING"):
                send("CAMPONG " + s[7:].strip())
        now = time.ticks_ms()
        if time.ticks_diff(now, last_beat) >= 3000:
            last_beat = now
            n += 1
            send("CAMALIVE %d" % n)
        ph = time.ticks_diff(now, t0) % 3000
        closed = ph >= 2400
        want = (col, closed and not rec, rec, not closed)
        if want != lit:
            draw(col, want[1], rec, want[3])
            lit = want
    except Exception:
        time.sleep(0.2)
    time.sleep_ms(20)
