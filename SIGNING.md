# Android signing

RobotDriver debug APKs are signed with one stable key so a later build can install over the previous one.

The private key is not in this repository.

On the build machine it lives at:

- `/cursor/stores/bot/robotdriver-signing/robotdriver-release.keystore`
- `/cursor/stores/bot/robotdriver-signing/signing.properties`

`android/app/build.gradle` reads `android/signing/signing.properties` when that folder is present. The folder is gitignored.

The APK the owner installed from release `v-camera-fix-1` was signed with a temporary debug certificate. The next stable-signed APK will not install over that one. Uninstall once, then install the stable-signed APK. Later builds signed with this same key can install as updates.
