# RobotDriver camera launcher.
# Setup starts this script itself. No button press is required for the picture.
# To skip RobotDriver for one power-on, hold the unlabeled button while the camera starts.
# Standby is not used to start the script. A stuck loading screen is cleared with a short Standby press.
try:
    import gc
    gc.collect()
    import bridge
except Exception as e:
    try:
        import led
        led.init()
        for i in range(50):
            led.setColor(i, 150, 80, 0)
        led.show()
    except Exception:
        pass
