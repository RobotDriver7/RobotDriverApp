# Huenit software launcher: runs when the camera's button is pressed at the stock screen (stock behaviour for /flash/main.py).
# It runs /flash/bridge.py (the PC<->camera bridge). To run the older link diagnostic instead, change the file name to relay.py.
try:
    f = open('/flash/bridge.py')
    src = f.read()
    f.close()
    exec(src)
except Exception as e:
    try:
        import led
        led.init()
        for i in range(50):
            led.setColor(i, 150, 80, 0)      # amber = launcher failed
        led.show()
    except Exception:
        pass
