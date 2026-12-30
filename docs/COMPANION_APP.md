# Optional Companion App Architecture (Zara Bridge)

A normal web app or Progressive Web App (PWA) runs inside the browser sandbox. **It cannot — and should not — bypass operating-system permissions or browser security boundaries.**

If you need deeper laptop or mobile controls (such as changing system settings, launching arbitrary apps, reading local files, sending SMS/texts, or controlling other apps), implement an optional, user-installed native companion app called **Zara Bridge**.

---

## 1. Platform Boundaries (What Requires the Companion App)

| Capability | Web App / PWA | Companion App (Native) |
| --- | --- | --- |
| Date / time, local reminders & notes | Supported natively | Optional encrypted sync |
| Open URL / web search | Supported (new tab, with confirmation) | Can open system handlers |
| Focus audio playback (Zara's own audio) | Supported + Media Session API | Full system media routing |
| Change Wi-Fi, Bluetooth, brightness, volume, DND | **Blocked by browser** | Platform APIs + OS consent |
| Launch arbitrary apps | **Blocked by browser** | Explicit allowlist of app IDs |
| Read/write local files outside picker | **Blocked by browser** | User-selected folder bookmarks/scopes |
| Send SMS / emails / WhatsApp / calls | **Blocked by browser** | OS share/intent or authorized API + confirmation |
| Always-on background wake word | **Unreliable / blocked when tab closed** | OS foreground service / mic entitlement |

---

## 2. Recommended Technology Stack

- **Desktop (Windows / macOS / Linux):** Tauri 2 (Rust backend + minimal tray UI) or native Swift (macOS) / C# WinUI (Windows).
- **Mobile (iOS / Android):**
  - **Android:** Kotlin companion service using explicit runtime permissions, Intents, and App Actions where allowed.
  - **iOS:** Swift companion app using Apple Shortcuts / App Intents (note: Apple strictly prohibits third-party apps from changing many system settings directly — honor those OS limits).

---

## 3. Security & Authentication Contract

Zara Bridge must follow all of the following security guarantees:

1. **Explicit One-Time Pairing:**
   - The companion app generates a short-lived (60-second) 6-digit pairing code and displays it natively on the device.
   - Pairing exchanges the code for an asymmetric, device-bound credential (Ed25519 key pair or WebAuthn-style key). The private key lives in the OS keystore (macOS Keychain, Windows DPAPI/Credential Manager, Android Keystore, iOS Keychain).
2. **Short-Lived Scoped Tokens:**
   - Every command from Zara’s web/server layer requires a signed, short-lived token (e.g., 5-minute TTL) scoped to a single capability (such as `media.control` or `apps.launch:<allowlisted-id>`).
   - No wildcard admin tokens.
3. **Encrypted Transport:**
   - Local loopback communication uses TLS or strict origin-pinned native messaging with `127.0.0.1` binding only (never `0.0.0.0` unauthenticated).
   - Remote relay (if ever enabled) must use end-to-end TLS + mutual device authentication.
4. **Native OS Permission Prompts:**
   - Request OS permissions lazily, only when the user enables a specific capability.
   - Never use accessibility hacks, silent privilege escalation, or undocumented APIs to bypass OS permission dialogs.
5. **Mandatory Confirmation for High-Impact Actions:**
   - Before deleting files, sending messages, modifying security/network settings, making purchases, or running any external action, require confirmation both in the Zara UI **and** optionally via a native OS prompt / biometric gate.
6. **Honest Execution Receipts:**
   - The companion app returns signed receipts (`confirmed`, `denied_by_user`, `permission_missing`, `unsupported_on_os`, `failed`).
   - Zara must **never** report an action succeeded unless it receives a `confirmed` receipt.
7. **Instant Revocation & Audit Log:**
   - Provide a **Revoke Paired Browser / Disconnect** button inside the companion app that immediately invalidates all tokens and clears the pairing key.
   - Keep a local, user-viewable action log (timestamp, capability, outcome) with **no** message contents, file contents, or secrets.

---

## 4. Suggested Capability API Shape

```json
POST /bridge/v1/actions/execute
Authorization: Bearer <short-lived-scoped-token>
Content-Type: application/json

{
  "requestId": "uuid",
  "capability": "apps.launch",
  "target": "com.spotify.music",
  "confirmedByUser": true,
  "nonce": "random-base64url",
  "expiresAt": "2026-12-30T17:00:00Z"
}
```

Response:

```json
{
  "requestId": "uuid",
  "status": "confirmed",
  "capability": "apps.launch",
  "detail": "Launched allowed app com.spotify.music.",
  "completedAt": "2026-12-30T16:59:58Z"
}
```
