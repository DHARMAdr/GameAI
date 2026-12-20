# Crystal Realms on phones and tablets

Three ways, from easiest to hardest. All use the SAME game code (`web/`), so every update reaches all of them.

## 1. Web app (PWA) - works on iPhone AND Android, no store, no cost
1. One time: GitHub -> repo **Settings -> Pages -> Source = GitHub Actions**. Then run **Actions -> "Deploy web version (PWA)"**.
2. Open `https://dharmadr.github.io/GameAI/` on the phone.
3. Android (Chrome): menu -> **Install app**. iPhone (Safari): Share -> **Add to Home Screen**.
4. It opens full screen and works with **no internet** (the service worker `web/sw.js` keeps every file).

## 2. Android APK (a real app file)
Actions -> **Build Android APK** -> Run workflow -> when green, download the artifact `Crystal-Realms-Android-APK`,
unzip, copy `Crystal-Realms-android-debug.apk` to the phone, open it (allow "install unknown apps" once).
It is debug-signed: fine for you and friends. For Google Play you need a release key and `./gradlew bundleRelease`.

## 3. iPhone app (needs an Apple Developer account, 99 USD / year)
Apple does not allow installing unsigned apps on a real iPhone. The workflow **Build iOS app** proves the app compiles
(simulator build). For a real IPA you need an Apple Developer account, a signing certificate and provisioning profile
stored as GitHub secrets, then an archive + export step instead of `CODE_SIGNING_ALLOWED=NO`. Until then use option 1 on iPhone.

## Controls on touch screens (`web/js/touch.js`)
Left thumb: joystick (touch the left third of the screen). Right thumb: drag to look. Buttons: jump/up, down (dragons),
use (F), attack/fire, run, menu, map, bag, and the 7 spell buttons across the top. First start on a phone selects the
Low graphics preset and a 30 FPS cap (Settings -> Quality to change).

## Multiplayer from a phone
Add the server address in Multiplayer (for example `192.168.1.20:8787`). Phone and PC must be on the same Wi-Fi,
or the host must forward the port.
