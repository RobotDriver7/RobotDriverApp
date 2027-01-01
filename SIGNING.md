# Android signing

RobotDriver release builds are signed with one stable key so a later build can install over the previous one.

The private key and its passwords are not in this repository.

The release build reads the key from environment variables when they are set:

- `ROBOTDRIVER_STORE_FILE`
- `ROBOTDRIVER_STORE_PASSWORD`
- `ROBOTDRIVER_KEY_ALIAS`
- `ROBOTDRIVER_KEY_PASSWORD`

If those are unset, Gradle reads the signing properties from the agent store:

- `/cursor/stores/self/signing/signing.properties`
- `/cursor/stores/self/signing/robotdriver-release.keystore`

`android/signing/signing.properties` is a local fallback only. That folder is gitignored.

The signing key changed for this release. Anyone upgrading from an older RobotDriver build has to uninstall the old app once, then install the new APK. Later builds signed with this same key can install as updates.
