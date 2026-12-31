# Diagnostics upload removed

RobotDriver previously had an optional background diagnostics upload. That design is removed. The app keeps the diagnostics log on the phone. A person can still send it with Email report, and can share a camera report from Diagnostics. Nothing is uploaded in the background.

## What was removed

- The published Postgres database declared in `cursor-app.json`.
- Migrations for `diag_events` and `diag_devices`.
- `POST` and `GET /api/diag`, including the Vite middleware and the `api/diag.js` handler.
- The client uploader that batched errors, crashes, sent lines, camera report text, and usage events.
- The public Share diagnostics toggle.
- The later owner unlock: Help, About, seven taps on the version, then an owner code checked on the server against `ROBOTDRIVER_DIAG_TOKEN`, which issued a device key required for writes.

## Why it was removed

The owner decided the public app should not collect diagnostics on a server until the privacy implications, including EU GDPR and personal data, are understood. A later design can revisit upload only after that review.

## What stayed

- The on-phone diagnostics log of sent lines, replies, and connection events.
- Email report, which opens the share sheet or the mail app with that log.
- Share camera report, which stays a manual action and does not write camera files.
