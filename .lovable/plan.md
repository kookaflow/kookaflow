# Optional app lock (Face ID / PIN) for native iOS

## What the user sees
- After signing in on the iPhone app, a one-time card: "Lock Kookaflow with Face ID?" with Turn on / Not now. Never shown on the website.
- Turning on asks for Face ID once, then asks for a 4–6 digit backup PIN (entered twice).
- Devices without Face ID/Touch ID go straight to PIN setup.
- When the app reopens after being in the background longer than the chosen time, a full-screen lock appears over everything: Face ID prompt first, "Use PIN" button, and "Sign out instead" link.
- 5 wrong PINs in a row: the app signs out and the user signs in with their password again.
- New "App lock" section in More → Security (native only): on/off, lock after (Immediately, 1 min, 5 min default, 15 min, 1 hour), change PIN, Face ID on/off.
- Signing out or deleting the account removes the lock and PIN from the phone.

## Plugin
`@aparajita/capacitor-biometric-auth` (Capacitor 8 compatible, SPM-friendly) for Face ID/Touch ID checks.
`@aparajita/capacitor-secure-storage` to keep the PIN hash and salt in the iOS Keychain (not in Preferences/localStorage).
Both are imported dynamically on native only, using the module-based call pattern already used for other plugins (never awaiting the plugin proxy).

## How the session stays secure
- The sign-in session itself is unchanged: it keeps being stored and refreshed exactly as today (`nativeAuthPersistence.ts`). The lock is a gate in front of the UI, not a replacement for the session.
- While locked, the app content is not rendered (not just covered), so nothing shows in the iOS app switcher snapshot; a blank cover is shown on background.
- Token auto-refresh continues to work behind the lock so sessions don't expire.
- The PIN is never stored. Stored: random 16-byte salt + PBKDF2-SHA256 hash (WebCrypto, 150k iterations), in the Keychain with "this device only" access. Comparison is constant-time.
- Wrong-attempt counter is stored in the Keychain too, so closing the app doesn't reset it.
- Lock-after timer uses the background timestamp from `@capacitor/app` state changes; a fresh cold launch with the lock enabled always locks.

## Technical details
Files:
- `src/lib/appLock.ts` (new): `isAppLockAvailable()` (native iOS only), enable/disable, `hashPin`/`verifyPin`, `shouldLock(backgroundedAt, now, timeout)`, attempt counter, `clearAppLock()`.
- `src/lib/appLock.test.ts` (new): hash never equals PIN, verify right/wrong PIN, 4–6 digits only, timeout rule, lockout after 5 attempts.
- `src/components/applock/AppLockGate.tsx` (new): wraps signed-in content in `AppLayout`, renders lock screen when locked.
- `src/components/applock/AppLockOffer.tsx`, `PinSetup.tsx`, `LockScreen.tsx` (new).
- `src/components/settings/SecuritySection.tsx`: native-only App lock controls.
- Sign-out paths (SignOut, SecuritySection, DangerZone) call `clearAppLock()`.
- AGENTS.md rule: app lock is a native-only UI gate over the existing session; PIN stored only as salted hash in Keychain.
- Memory: save the app-lock product rules (optional, iOS only, 5-minute default, 5 attempts → sign out).

## iOS build changes (on the Mac)
1. `npm install` (adds the two plugins), `npm run build:mobile`, `npx cap sync ios`.
2. `ios/App/App/Info.plist`: add `NSFaceIDUsageDescription` = "Kookaflow uses Face ID to unlock the app." (required, or iOS crashes on first Face ID use).
3. No new Xcode capability needed; Keychain access works by default. Increment build number, archive, upload to TestFlight.
4. Android: the plugins are added but the feature stays hidden on Android until enabled later.

Nothing changes on the website; Publish has no effect on this feature.
