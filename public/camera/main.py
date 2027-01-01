# RobotDriver camera launcher.
# The factory screen starts first. This script runs after the unlabeled button is held
# about 2 seconds at the HUENIT home screen, or after the phone starts the script.
# Standby is power/reset. A short Standby press stops this script and returns home.
# It runs bridge.py, which draws the English camera screen and answers the phone and the arm.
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
