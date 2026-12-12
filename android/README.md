# NetPath AI for Android

A small Kotlin shell that opens <https://netpath-ai.vercel.app> full screen in a
`WebView`. The site is a touch-driven canvas tool, so the app adds only what a
browser tab gives: back navigation, an offline screen and window insets that keep
the canvas clear of the system bars.

- Package: `com.ahmad6807.netpathai`
- Version: 1.0 (versionCode 1)
- minSdk 24, targetSdk 35, compileSdk 35
- No libraries except androidx core, activity and core-splashscreen

## Install the APK

Download `NetPathAI-1.0.apk` from the **android-v1.0** release:
<https://github.com/Ahmad6807/NetPath-AI/releases/download/android-v1.0/NetPathAI-1.0.apk>

Open the file on the phone. If Android asks, allow **install unknown apps** for
the browser or file manager that opened it (Settings → Apps → Special access →
Install unknown apps), then tap Install again.

## What works

- The full graph studio: drag nodes, draw edges, set weights, run pathfinding
  and search algorithms step by step, and compare cost, time and nodes expanded.
- Touch drag keeps working: no long-press context menu and no text selection on
  the canvas, and no touch listener intercepts gestures.
- Zoom is off: `setSupportZoom(false)`, built-in zoom controls off, and the
  site's own viewport (`maximum-scale=1`) is left as it is, so pinch does not
  scale the page and does not break canvas drags.
- Back follows the page history, then leaves the app. Only
  `netpath-ai.vercel.app` stays inside; other hosts open in the system browser.
- A failed page load shows an offline screen with Retry.
- Rotation keeps the page (the activity handles the config change and the
  WebView state is saved anyway).
- Edge-to-edge layout with window insets so the canvas sits below the status bar
  and above the navigation bar, `adjustResize` for the keyboard, and white
  system bar icons on the brand orange `#FF3C00`.
- Splash screen on `#FF3C00`, JavaScript, DOM storage, cookies, mixed content
  compatibility and the Chrome user agent.

## Build it

Requirements: JDK 17, Gradle 8.9, Android SDK with `platforms;android-35` and
`build-tools;35.0.0`. Android Studio works too (open the `android` folder).

```bash
cd android
echo "sdk.dir=$ANDROID_HOME" > local.properties
gradle assembleRelease        # or: gradle wrapper, then ./gradlew assembleRelease
```

The signed APK is at `app/build/outputs/apk/release/app-release.apk`. It is
signed with `release/keystore.jks` (alias `netpathai`), and the passwords are in
`release/keystore.properties` and `release/keystore.txt`. Those files are
committed so the CI build in `.github/workflows/android.yml` can sign without
extra secrets — keep them if you publish future updates with the same signature.

## Layout

```
app/src/main/java/com/ahmad6807/netpathai/MainActivity.kt   the whole shell
app/src/main/res/layout/activity_main.xml                   WebView + offline screen
app/src/main/res/drawable/app_icon.png                      512 px icon
app/src/main/res/mipmap-*/ic_launcher.png                   legacy icons
app/src/main/res/drawable-xxxhdpi/ic_launcher_foreground.png adaptive foreground
tools/make-icons.py                                         regenerates every icon
```
