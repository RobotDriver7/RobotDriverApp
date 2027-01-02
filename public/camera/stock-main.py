# Stock camera stream reconstructed from the public community camera dump notes.
# This script runs after the camera button is pressed.
# It streams QVGA JPEG frames on the camera USB port at 1,500,000 baud.
# Do not remap USB pins 4 and 5.
import sensor
import image
import time
from machine import UART

sensor.reset()
sensor.set_pixformat(sensor.RGB565)
sensor.set_framesize(sensor.QVGA)
sensor.skip_frames(time=200)
sensor.set_auto_gain(False)
sensor.set_auto_whitebal(False)

repl = UART.repl_uart()
try:
    repl.init(1500000, 8, 0, 0, timeout=1000, read_buf_len=4096)
except Exception:
    pass

clock = time.clock()
while True:
    clock.tick()
    img = sensor.snapshot()
    jpg = img.compress(quality=60)
    repl.write(jpg)
