# RobotDriver

RobotDriver is an unofficial phone and desktop app for placing and running light laser jobs on a HUENIT modular arm. It is not affiliated with, endorsed by, or supported by HUENIT or its manufacturer.

Live app: [https://robotdriver.apps.grok.bot](https://robotdriver.apps.grok.bot)

Android download: [https://github.com/RobotDriver7/RobotDriverApp/raw/downloads/RobotDriver.apk](https://github.com/RobotDriver7/RobotDriverApp/raw/downloads/RobotDriver.apk)

The APK is on the `downloads` branch, not on `main`. The in-app Help link and this README both use that one download URL. The live app path `/download/RobotDriver.apk` redirects there.

The signing key changed. Anyone upgrading from an older RobotDriver build has to uninstall the old app once, then install this APK. Later builds signed with the new key can install as updates.

## What you can do

- Connect the arm over USB or Bluetooth. Skip Connect to stay in Mock. Mock practices laser work and Jog with the simulated arm.
- Design with text, photos, shapes, snowflakes, and imported G-code.
- Place the job on the mat with the HUENIT camera on the arm, preview the path, and burn with Stop always available.
- Practice a burn offline in **Sim Burn**, then send the same design to the guarded Burn screen.
- Turn a design into a printable STL with **Make 3D**: raised, engraved, lithophane, cookie cutter, stamp, or keychain.
- Keep the HUENIT camera on the arm for placement and AI Models. Plug it into the phone only for setup. The phone's own camera is not used.
- Jog works in Mock with the simulated arm. AI Models uses the real arm and the camera on the arm.
- Keep setup, jobs, and diagnostics on the device. There is no account, backend, or database.

## Safety

The laser is a class 4, 2.5 W diode. Wear wavelength-rated goggles, keep the beam path clear, and never leave a running job unattended.

The arm has no limit switches. RobotDriver never sends `G28`. Home raises Z, then moves with `G1`.

A first burn asks for confirmation. Disconnect, Stop, or leaving the page commands the laser off. A browser cannot promise that command arrives if the page is already closed.

Read the in-app disclaimer before connecting a real arm. Material presets are starting points, not guarantees.

## Build the web app

```bash
npm install
npm test
npm run build
npm run dev
```

The production files land in `dist/`. `npm run dev` serves the app locally.

## Build the Android app

Install Android Studio or the Android SDK, then:

```bash
npm install
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

The debug APK is `android/app/build/outputs/apk/debug/app-debug.apk`.

Move any existing `public/download/RobotDriver.apk` out of the project before `npm run build` and `npx cap sync android`, so the old APK is not packed inside the new one.

## Credits and licenses

RobotDriver's own code does not yet have a license file. See the note below before reusing it.

- [Huenit Control Center](https://github.com/ledicarus/huenit-control-center) is MIT licensed, Copyright (c) 2026 Huenit Control Center contributors. The optional camera bridge in `public/camera/bridge.py` is derived from those notes. The MIT notice is in `public/camera/LICENSE-MIT.txt`.
- [huenit_community_sdk](https://github.com/elandivar/huenit_community_sdk) is unofficial documentation. It publishes no license, and none of its files are bundled here.
- Inter and the Liberation fonts are under the SIL Open Font License 1.1.
- three.js is MIT. jsQR is Apache-2.0. QRCode for JavaScript is MIT.

More protocol notes are in [PROTOCOL.md](PROTOCOL.md) and [CREDITS.md](CREDITS.md).

## License for this project

No license has been chosen for RobotDriver's own code yet. Until the owner adds one, the source is visible but not offered under an open-source license. The MIT notice above applies only to the borrowed camera-bridge material.
