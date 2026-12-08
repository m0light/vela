# Bundled ad blocker

Vela loads a Chrome/Chromium extension into its player session. It does **not**
ship one, because uBlock Origin is licensed under GPL-3.0: distributing it
inside Vela would make the combined work GPL-3.0 too.

## Load your own build (no licence impact)

1. Download a uBlock Origin release that ships the Chromium (MV2) package,
   e.g. `uBlock0_<version>.chromium.zip`, from
   <https://github.com/gorhill/uBlock/releases>.
2. Unzip it so `manifest.json` sits directly inside
   `%APPDATA%\Vela\extensions\ublock\`.
3. Restart Vela. The log line `adblock extension loaded` confirms it.

Vela also checks `vendor/ublock` (development) and
`resources/extensions/ublock` (packaged).

## If the extension does not appear

- Chromium removed Manifest V2; `electron/main.ts` disables the removal
  features so MV2 still loads. A fork that removes those switches will lose
  uBO support.
- uBO must be the Chromium build, not the Firefox one.
- Blocking an ad CDN that also serves playback can break a player. If a title
  stops playing after installing uBO, disable the blocker and compare.
