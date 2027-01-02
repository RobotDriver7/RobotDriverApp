# CanMV K210 LCD and sensor helpers.
# The panel is 320x240 on pins 36-39. QVGA RGB565 matches that size.
# Keep a single QVGA frame. Two frames cost about 384 KiB and can white-screen this board.
# lcd.init() with no picture leaves the panel white, so every init draws a dark frame.

W = 320
H = 240
BG = (28, 32, 40)
INK = (244, 241, 234)
GOLD = (226, 197, 106)
RED = (220, 90, 70)
GREEN = (143, 212, 168)


def collect():
    try:
        import gc
        gc.collect()
    except Exception:
        pass


def lcd_pins():
    # CanMV maps LCD_CS, LCD_RST, LCD_RS, and LCD_WR to pins 36-39 at boot.
    # sensor.reset can remux those pins, so restore them before lcd.init().
    try:
        from fpioa_manager import fm
        fm.register(36, fm.fpioa.SPI0_SS3, force=True)
        fm.register(37, fm.fpioa.GPIOHS30, force=True)
        fm.register(38, fm.fpioa.GPIOHS31, force=True)
        fm.register(39, fm.fpioa.SPI0_SCLK, force=True)
    except Exception:
        pass


def lcd_on():
    collect()
    lcd_pins()
    import lcd
    try:
        lcd.init()
    except Exception:
        lcd.init(freq=15000000)
    try:
        lcd.rotation(0)
    except Exception:
        pass
    try:
        lcd.clear()
    except Exception:
        try:
            lcd.clear(0)
        except Exception:
            pass
    try:
        import image
        img = image.Image(size=(W, H))
        img.draw_rectangle(0, 0, W, H, color=BG, fill=True)
        lcd.display(img)
        img = None
    except Exception:
        try:
            lcd.draw_string(20, 20, "RobotDriver", lcd.WHITE, lcd.BLACK)
        except Exception:
            pass
    collect()
    return True


def paint(title, lines, foot=""):
    lcd_on()
    import lcd
    import image
    img = image.Image(size=(W, H))
    img.draw_rectangle(0, 0, W, H, color=BG, fill=True)
    img.draw_string(20, 16, str(title)[:18], color=GOLD, scale=2)
    y = 64
    for line in lines:
        img.draw_string(20, y, str(line)[:28], color=INK, scale=1)
        y += 22
    if foot:
        img.draw_string(20, 200, str(foot)[:28], color=GREEN, scale=1)
    lcd.display(img)
    img = None
    collect()


def logo():
    paint("RobotDriver", ("Safe mode", "Vision is off", "CAMOK"), "Boot confirmed")


def error(text):
    msg = str(text).replace("\n", " ")
    try:
        paint("Camera error", (msg[:28], msg[28:56], msg[56:84]), "Restart the camera")
    except Exception:
        try:
            import lcd
            lcd_pins()
            lcd.init()
            lcd.draw_string(16, 16, "Camera error", RED, BG)
            lcd.draw_string(16, 48, msg[:28], INK, BG)
        except Exception:
            pass


def sensor_on():
    collect()
    import sensor
    sensor.reset()
    sensor.set_pixformat(sensor.RGB565)
    sensor.set_framesize(sensor.QVGA)
    try:
        sensor.set_windowing((W, H))
    except Exception:
        pass
    try:
        sensor.run(1)
    except Exception:
        pass
    try:
        sensor.skip_frames(time=200)
    except Exception:
        for _ in range(4):
            try:
                sensor.snapshot()
            except Exception:
                break
    try:
        sensor.set_vflip(1)
        sensor.set_hmirror(1)
    except Exception:
        pass
    # sensor.reset can remux the LCD pins on this K210 board.
    lcd_on()
    collect()
