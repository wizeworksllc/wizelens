# WizeLens for iPhone, iPad, and Apple Watch

Native SwiftUI apps for a WizeLens cloud: see what broke, acknowledge or mute an alert, resolve an error. iOS 18 and
watchOS 11 or newer. No packages from others.

| Folder | What |
| --- | --- |
| `LensKit` | Shared by all apps: answers of the API, calls, sign-in, keychain, number formats, the mark |
| `WizeLens` | The iPhone and iPad app |
| `WizeLensWatch` | The watch app, inside the iPhone app. It gets its sign-in from the phone |
| `WizeLensUITests` | Goes through the app on a simulator, against the demo cloud |
| `scripts` | The demo cloud, and the app icons drawn from the logo |

## Work on it

```bash
pnpm install && pnpm build               # once, from the repo root: the demo cloud runs the built packages
node apple/scripts/demo-cloud.mjs        # a cloud in memory at http://localhost:5977, with sample traffic
open apple/WizeLens.xcodeproj            # needs Xcode 26 or newer
```

In the app, tap **I run my own WizeLens**, type `http://localhost:5977`, and sign in with the account the script prints.

- **A real iPhone or iPad:** start the demo with `LAN=1` and type the address it prints. Everyone on your network can
  open it then, and its password is public, so stop it when you are done.
- **Notices on a simulator:** start the demo with `SIMULATOR=booted`. They come without a key from Apple.
- **The watch on a simulator:** paired simulators often cannot talk to each other. Give a debug build its sign-in with the
  launch variable `WIZELENS_SESSION`: `{"server":"http://localhost:5977","cookie":"wizelens.session_token=…"}`.

## Test it

```bash
cd apple/LensKit && swift test                                    # seconds, no simulator
DEMO_CLOUD=http://localhost:5977 swift test                       # also every change the apps make, on the demo cloud
# the app's own tests acknowledge an alert, so start the demo cloud again before each run
cd .. && xcodebuild test -scheme WizeLens -destination 'platform=iOS Simulator,name=iPhone 17'
```

`LensKit/Tests/LensKitTests/Fixtures` holds answers of a real cloud. When an answer changes, save the new one there.

## Notices (one time)

1. In the Apple Developer site, under **Keys**, make a key with **Apple Push Notifications service**. Download the `.p8` file:
   Apple gives it once.
2. Give the cloud the three values: `WIZELENS_CLOUD_APNS_KEY` (the file's text), `WIZELENS_CLOUD_APNS_KEY_ID`, and
   `WIZELENS_CLOUD_APNS_TEAM_ID`. For app.wizelens.com they are Key Vault secrets (see `deploy/README.md`).
3. In the app, open Settings and tap **Send a test**.

The App Store app gets notices only from a cloud with WizeWorks' key. To get them from your own cloud, build the app with
your own team and bundle id, and set `WIZELENS_CLOUD_APNS_TOPIC` to that id.

## Release it

1. In App Store Connect, add an app with the bundle id `com.wizelens.app`. This id cannot change later.
2. Raise `CURRENT_PROJECT_VERSION` (and `MARKETING_VERSION` for a new version) in the project.
3. In Xcode: **Any iOS Device**, **Product > Archive**, **Distribute App**. The watch app goes along.
4. Under **App Privacy**, the policy is `https://wizelens.com/privacy/`. The app collects an email address, a name, a user id, and a
   device id, all linked to the person, only to make the app work, and never for tracking.
5. Give App Review an account on app.wizelens.com with a project that has data. The app sells nothing and links to no prices.
