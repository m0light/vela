# Installing Vela on iPhone (free, no Mac, no paid account)

Vela's iOS build is an **unsigned IPA** made by GitHub Actions. There is no paid
Apple Developer Program, no TestFlight and no Mac in the loop. Each person signs
the IPA with their own **free Apple ID** on their iPhone using SideStore (or
Sideloadly over USB). Signing with a free Apple ID is free, and each user's own
account keeps the app valid for 7 days at a time; SideStore refreshes it
on-device over Wi-Fi.

## What you need

- An iPhone on iOS 16 or newer, with a passcode.
- A free Apple ID signed into the iPhone (two-factor authentication is fine and
  works with SideStore).
- Wi-Fi on the iPhone.
- **Any computer once** to install SideStore and create the pairing file. After
  that, refreshes happen on the phone and no computer is needed.
- The unsigned IPA: from the GitHub Actions run's `vela-ios-unsigned-ipa`
  artifact (download and unzip it to get `vela-ios-unsigned.ipa`).

Free Apple ID limits, enforced by Apple: **3 sideloaded apps at a time**
(SideStore counts as one), about **10 new App IDs per week**, and apps expire
after **7 days** unless refreshed. Refreshing or installing an updated IPA over
the old app keeps your library and progress; deleting the app does not.

## 1. Install SideStore once (needs a computer)

Follow the official SideStore guide for current screenshots and download links:
<https://docs.sidestore.io/docs/installation/install> (prerequisites:
<https://docs.sidestore.io/docs/installation/prerequisites>).

The short version with a Windows PC and the USB cable:

1. Install the prerequisites from the SideStore guide: **iloader** on the PC and
   **LocalDevVPN** from the App Store on the iPhone.
2. Connect the iPhone to the PC with USB; tap **Trust** and enter the passcode.
3. Open **iloader**, sign in with your Apple ID, select your iPhone and choose
   **Install SideStore (Stable)**.
4. On the iPhone: **Settings → General → VPN & Device Management**, select your
   Apple ID under "Developer App", tap **Trust**, then **Allow & Restart**.
5. **Settings → Privacy & Security → Developer Mode**, turn it on and let the
   phone restart.
6. Open **LocalDevVPN** and tap **Connect**. Keep it connected when SideStore
   refreshes apps (SideStore uses it to install on-device; it is a local VPN
   only).
7. Open **SideStore**, sign in with the same Apple ID, go to **My Apps** and tap
   the **7 DAYS** counter next to SideStore to finish setup (approve creating or
   refreshing the signing certificate if asked).

Your pairing file can stop working after an iOS update or reset. Recreate it
with iloader if SideStore reports pairing errors. If login fails, the SideStore
guide explains switching the Anisette server in SideStore's settings.

### USB alternative: Sideloadly

If you only want Vela onto your own iPhone quickly and have the USB cable, you
can skip SideStore for now: download Sideloadly from <https://sideloadly.io>,
connect the iPhone, drag `vela-ios-unsigned.ipa` into Sideloadly, enter your
Apple ID and start. It signs with the same free Apple ID (7-day expiry). You
have to reconnect to the PC to renew after 7 days. Enable Developer Mode and
trust the developer profile as above when prompted.

## 2. Install Vela with SideStore

1. Download the `vela-ios-unsigned-ipa` artifact from the **iOS Build** workflow
   run on GitHub and unzip it. You get `vela-ios-unsigned.ipa`.
2. Get that file onto the iPhone: the simplest way is to host the IPA at a
   direct HTTPS link (for example a public release in a small `vela-builds`
   repository), open the link in Safari on the iPhone and save the IPA to
   **Files**. Alternatively use SideStore's install-from-URL option with that
   link.
3. Open **SideStore → My Apps → +**, choose the IPA file, and sign it with your
   Apple ID. Wait for the install to finish.
4. To update later, download the new IPA and install it over Vela the same way.
   Do not delete the old app first; keeping the same bundle ID (`app.vela.mobile`)
   is what preserves your data.

### Keeping it alive

SideStore shows the days remaining next to each app. Tap the expiry counter to
refresh manually, or leave SideStore's background refresh working over Wi-Fi
(LocalDevVPN connected, pairing file valid). Refresh before the 7 days run out;
your data stays intact.

## 3. Installing on a friend's iPhone (no USB or PC for them)

Apple ties free signing to the signing Apple ID and the device, so you cannot
hand a friend a copy signed by your account. Instead:

1. Share the **unsigned** IPA link (keep the source repository private if you
   only want to share the app; the IPA can live in a public builds repo).
2. Each friend does the one-time SideStore setup on their own phone and signs
   the IPA with **their own** Apple ID. If they have no computer at all, someone
   with a computer needs to install SideStore on their phone once; after that
   they only need the IPA link and Wi-Fi.
3. Never share an Apple ID, password or signing certificate.

**Key warning:** Vela builds may embed build-time API keys (for example a TMDB
read token) in the JavaScript bundle. Anyone who can download the IPA can
extract them. Use a dedicated key for shared builds, or only share the IPA
privately.

## Cost

Everything above is free: SideStore, LocalDevVPN, iloader/Sideloadly, the free
Apple ID, and GitHub Actions standard runners on a public repository. The only
optional paid upgrade is the $99/year Apple Developer Program, which replaces
the 7-day refresh with 1-year signing and enables TestFlight; it is not required
for this setup and nothing in the code depends on it.
