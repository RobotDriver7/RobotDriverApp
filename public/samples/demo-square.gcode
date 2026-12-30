; HUENIT demo: small square near the official home pose.
; Home is X0 Y180 Z0. Keep the workspace clear before running.
G21 ; millimeters
G90 ; absolute coordinates
G0 X0 Y180 Z15 F3000
G1 Z5 F1200
G1 X20 Y180 F1800
G1 X20 Y200
G1 X0 Y200
G1 X0 Y180
G0 Z15
G0 X0 Y180 Z0 F3000
M400
