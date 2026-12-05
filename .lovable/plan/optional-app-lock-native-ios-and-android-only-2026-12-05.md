# Optional App lock (native iOS and Android only)

## Plugin
`@capgo/capacitor-native-biometric` pinned to **8.9.3** (peer `@capacitor/core >=8.0.0`, works with 8.6). Version 9.x needs Capacitor 9, so it is not used. Imported dynamically on native only, using the module-based call pattern (never awaiting the plugin proxy).

## What the user sees
- More → Account: toggle "Lock with Face ID", "Lock with Touch ID" or "Lock with fingerprint", matching the device. Off by default. Hidden on the website, and hidden when the device has no biometrics or passcode set up.
- Switching it on asks for biometrics once; the setting is saved only if that succeeds. If cancelled, the toggle stays off.
- When the app opens, or comes back after more than 1 minute in the background, a full-screen lock shows the Kookaflow logo and an "Unlock" button, and the biometric prompt appears straight away. Device passcode is allowed as a fallback.
- Failed or cancelled unlock: stay on the lock screen. "Sign out instead" link signs out and goes to login.
- Sign-out and account deletion switch the lock off automatically.

## How it fits with sign-in
- No changes to sign-in, session storage or `resolveNativeSession()`. The lock is purely a UI layer shown over signed-in pages.
- The launch check runs as now; the lock reads its own setting from Preferences in parallel and never delays routing.
- Signed-in content is hidden behind the lock (not rendered underneath) so it doesn't show in the app switcher preview.
- Login/signup pages are never locked.


## When the lock starts and pauses
- The 1-minute timer starts only when the app goes fully into the background (`appStateChange` isActive=false, plus `pause` event on Android/iOS), never on a brief inactive moment such as Control Centre or a system alert.
- The lock never triggers during: a RevenueCat purchase or restore, the Google Calendar connect flow and its deep-link return, the Share sheet or file export, or the biometric prompt itself. Each flow calls `suspendAppLock(reason)` before it starts and `resumeAppLock(reason)` in a `finally` when it finishes; the timer is reset on resume. Suspensions are counted per reason, with a safety expiry (10 min) so a crashed flow can't disable the lock forever.
- Deep links (com.kookaflow.app://) are still handled while the lock is showing: the existing listener keeps running, and the Google Calendar return is processed and its result shown once unlocked.

## Technical details
- `src/lib/appLock.ts` (new): `getBiometryInfo()` (available + type → label), `authenticate(reason)` with device passcode fallback, Preferences key `app_lock_enabled`, `shouldLockOnResume(backgroundedAt, now)` (> 60 s), `clearAppLock()`.
- `src/lib/appLock.test.ts` (new): label per biometry type, 1-minute rule (59 s no lock, 61 s lock), inactive-only never starts the timer, purchase in progress → no lock, Google connect return → no lock, the biometric prompt doesn't trigger another lock, off by default, cleared on sign-out.
- Suspend/resume wired into `revenuecat.ts` purchase/restore, `ConnectedCalendars.tsx` + `nativeDeepLinks.ts` Google flow, `nativeFileShare.ts`, and `appLock.authenticate()`.
- `src/components/applock/AppLockGate.tsx` (new): in AppLayout; locks on cold start if enabled, tracks background time via `@capacitor/app` `appStateChange`.
- `src/components/applock/LockScreen.tsx` (new): logo, Unlock, Sign out instead; respects safe areas.
- `src/components/settings/SecuritySection.tsx` (or Account section on More): native-only toggle.
- Sign-out paths (SignOut, SecuritySection, DangerZone) call `clearAppLock()`.
- AGENTS.md rule: app lock is a native-only UI gate over the existing session and must not touch auth or the launch check.
- Memory: save the product rules (optional, off by default, 1-minute background timeout, passcode fallback, off on sign-out/deletion).

## Manual native changes
iOS — `ios/App/App/Info.plist`:
```text
<key>NSFaceIDUsageDescription</key>
<string>Kookaflow uses Face ID to unlock the app.</string>
```
(Required; without it iOS crashes on the first Face ID prompt.) No Xcode capability needed.

Android — `android/app/src/main/AndroidManifest.xml`:
```text
<uses-permission android:name="android.permission.USE_BIOMETRIC" />
```
(The plugin normally merges this itself; add it if it's missing from the merged manifest.)

Then on each machine: `npm install`, `npm run build:mobile`, `npx cap sync ios` / `npx cap sync android`, bump build number, upload. Publishing the website changes nothing here.
