# RobotDriver and current laser apps

Compared with LightBurn, xTool Creative Space, LaserGRBL, and the Glowforge app. RobotDriver stays phone-first, for a 2.5 W diode on a small HUENIT arm.

## What those apps do that RobotDriver still does not

- A desktop-density editor with node editing, boolean shapes, and a camera overlay of the whole bed. Layout here is a phone canvas: move, scale, rotate, snap, align, and layers.
- Vendor cloud libraries, shared machine profiles, and measured cut charts for many wattages.
- Rotary, passthrough, and large-format framing. The arm reach is the limit here.
- Print-and-cut registration from a fixed overhead camera. RobotDriver uses the HUENIT camera and a printed mat.

## What this round added

- A layout canvas for several objects, with drag, scale and rotate handles, inch-grid snapping, align, distribute, undo, and redo.
- Per-object line or fill, with its own power, speed, passes, fill interval, angle, both-direction fill, and overscan.
- Photo trace smoothing, plus gamma, contrast, and sharpen before the trace. Raster jobs can scan on an angle and in one direction.
- Several fonts, including Display, and arc text for outline and filled letters.
- SVG and DXF import, array, kerf, local projects, duplicate, and a shareable project file.
- The focus-strip pick already saves power, speed, or focus onto the material library.

## What RobotDriver already does better on a phone

- Mat registration, reach limits, and a motion queue aimed at this arm, including the no-homing safety rule.
- Guided camera-bridge install with backup and restore, including the Android app USB path.
- Focus strip, material starting settings, pause and resume, job time, and an animated toolpath preview.
- Setup transfer between phone and computer without an account.

## Deferred

- Node-level vector editing and boolean union or subtract.
- A live overhead camera overlay like Glowforge. Placement stays on the mat map.
- Cloud material catalogs and accounts.
