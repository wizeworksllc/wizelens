---
title: iPhone, iPad, and Apple Watch
description: See what broke, acknowledge an alert, and resolve an error from your phone, tablet, or watch, on the hosted cloud or your own.
---

The WizeLens apps show a [WizeLens Cloud](/docs/cloud/): app.wizelens.com, or one you host. They need iOS or iPadOS 18, or
watchOS 11, or newer.

The apps are not in the App Store yet. Until then, build them from the source with Xcode: see
[apple/README.md](https://github.com/wizeworksllc/wizelens/blob/main/apple/README.md).

## Sign in

1. Open the app and tap **Sign in**. For your own cloud, tap **I run my own WizeLens** first and type its address. It must
   use https, unless it is on your own network.
2. Your cloud's sign-in page opens. Sign in as usual: password, passkey, two-step code, or single sign-on.
3. Tap **Continue** to let the app in.

The app then shows under your signed-in devices, and you can sign it out from there. Your own cloud must be a version that
has app sign-in; the app tells you when it is too old.

## What you can do

| Tab | What it shows |
|---|---|
| **Home** | What needs you now, requests, errors, and speed, new errors, and the busiest services |
| **Alerts** | Every rule, firing ones first. **Acknowledge** or **Mute** one, and see its history |
| **Problems** | What is above normal, and the likely cause |
| **Errors** | Error groups with their stack, where they happen, and their newest traces. **Resolve**, **Ignore**, or **Reopen** one |
| **Uptime** | Each check, its uptime, and its incidents |

Pick the project at the top left, and the time range at the top right. Viewers can read everything; changing an alert or an
error needs the member role or higher. Rules, checks, and projects are made on the web.

## Notifications

Tap **Turn on notifications** on Home, or the switch in the app's settings. You then hear when an alert fires, each reminder, and
when it clears. This does not depend on the rule's channels, so a rule with no channel reaches the app too.

- **Acknowledge** and **Mute for 1 hour** are on the notification itself. Press and hold it to see them.
- **Projects:** turn off the ones you do not want. This counts for all your devices.
- **Send a test** in the app's settings shows if they arrive.

Notifications go through Apple. See [Privacy](/privacy/#the-iphone-ipad-and-apple-watch-apps) for what they hold.

## Apple Watch

The watch app comes with the iPhone app and gets its sign-in from it. It shows what is firing or down in all your projects, and
you can acknowledge or mute there. Notifications on your iPhone show on the watch as well.

## Notifications from your own cloud

Your cloud needs a push key from Apple, and your own build of the app. Apple accepts notices for an app only from the team that
signed it. In the Apple Developer site, make a key with **Apple Push Notifications service**, and start the cloud with:

| Environment variable | Value |
|---|---|
| `WIZELENS_CLOUD_APNS_KEY` | The text of the `.p8` file. On one line, with `\n`, is fine |
| `WIZELENS_CLOUD_APNS_KEY_ID` | The key's id |
| `WIZELENS_CLOUD_APNS_TEAM_ID` | Your team's id |
| `WIZELENS_CLOUD_APNS_TOPIC` | Your build's bundle id. Default: `com.wizelens.app` |

Without them, the apps still work with your cloud, with no notifications.
