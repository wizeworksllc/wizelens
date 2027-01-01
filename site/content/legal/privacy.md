---
title: Privacy
description: Your choices about optional website analytics, what the WizeLens software and apps send, and what WizeLens Cloud keeps.
updated: December 31, 2026
---

This policy covers the website at wizelens.com, the WizeLens software, the WizeLens apps for iPhone, iPad, and Apple Watch, and
WizeLens Cloud at app.wizelens.com. It is written by WizeWorks LLC, Visalia, California ("we"). Website analytics are optional, the software does not send us
your data, and the hosted cloud keeps only what it needs to run your account and show you your telemetry.

## This website

- **Your choice.** We keep analytics off unless you choose “Allow analytics.” We store your preference in this browser’s local storage. You can use the whole site if you decline.
- **Optional Google Analytics.** If you agree, we load Google Tag Manager and Google Analytics on wizelens.com. Google receives information such as the pages you visit, the referring site, campaign information, interactions with links, and browser and device details. Analytics cookies help distinguish visits. We use the reports to understand which content and campaigns bring visitors to the site. [How Google uses this information](https://policies.google.com/technologies/partner-sites).
- **Changing your mind.** Choose **Analytics settings** in the footer to turn off future collection in this browser. This reloads the page and clears the site's Google Analytics cookies. It does not erase previously collected reports. The website setting does not enable analytics in WizeLens Cloud or the software you install.
- **Server logs.** Our servers may keep standard request logs, such as IP address, browser type, and the page asked for, for
  a short time to keep the site running and safe. We do not use these logs to identify you. Traffic to the site passes through
  Cloudflare, which protects it and handles the same request details for us.

## The WizeLens software

The WizeLens add-ons and the local hub run on computers you control. WizeLens Cloud runs on yours, or on ours at
app.wizelens.com.

- **Your data stays with you.** When you self-host, traces, logs, metrics, and errors are stored on your own machines, in your
  own hub, or in your own cloud database. They are never sent to WizeWorks.
- **No telemetry.** The software does not send usage data, crash reports, or anything else to us. Emails from a WizeLens Cloud
  load the WizeLens mark from wizelens.com.
- **You decide where data goes.** Data leaves an app only for the hub or the cloud you point it at with `WIZELENS_ENDPOINT`. The
  Java, Python, and Go SDKs send to a hub on the same machine (`localhost:5960`) until you set it.
- **Package checks.** The hub and the cloud check the names and versions of your packages with OSV (osv.dev). Nothing else is
  sent. `--no-osv` on the hub or cloud, or `WIZELENS_PACKAGES=false` in an app, turns it off.
- **Secrets are redacted.** Before anything is stored, values for keys such as `authorization`, `cookie`, `password`, `token`,
  `secret`, `apikey`, and `connectionstring` become `[redacted]`. URL queries keep their keys (`token=[redacted]`), cookies
  keep their names and flags, and JWTs, cloud and API keys, private keys, and card numbers inside any value or log line become
  a typed marker such as `[redacted:jwt]`.

If you self-host WizeLens Cloud for your team, you are responsible for the data in it and for telling your team how it is used.

## The iPhone, iPad, and Apple Watch apps

The apps show what is in a WizeLens Cloud: ours, or one you or your company runs.

- **What they connect to.** The apps talk only to the cloud you sign in to. With a cloud you host, what you see in the app
  does not pass through us. The apps have no ads, no analytics, and no tracking.
- **Signing in.** You sign in on the cloud's own web page, in a browser window the app opens. The app never sees your password.
  The cloud gives it a sign-in of its own, listed with your other signed-in devices, where you can end it.
- **What stays on the device.** The sign-in, in the device's keychain, and your choices: the cloud's address, the project, and
  the time range. A paired Apple Watch gets the sign-in from your iPhone and keeps it in its own keychain. The apps do not save
  your telemetry on the device.
- **Notifications are your choice.** They are off until you turn them on. The cloud then keeps an address for your device that
  Apple gives out (a push token), and which projects you turned off. It deletes the push token when you turn notifications off
  or sign out.
- **Notifications go through Apple.** An alert's notice holds the alert's name, the project's name, a short message with the
  value, which can name a service or an endpoint, and the ids the app needs to open it. Apple delivers it to your device, and
  your iPhone can show it on your watch. Notices can show on a locked screen; you change that in the device's settings.
- **Apple's own reports.** If you chose in the device's settings to share analytics with app developers, Apple may give us
  crash reports and usage numbers for the app. Apple's privacy policy covers what Apple collects.

## WizeLens Cloud at app.wizelens.com

- **Who runs it and where.** We run it on Microsoft Azure in the United States (the Central US region). Traffic to and from it
  passes through Cloudflare, which protects it.
- **Account data.** Your name, email, a hashed password, your two-step sign-in settings and passkeys, and each signed-in
  device's IP address and browser or app. We use the device data for your list of signed-in devices and for new sign-in emails.
- **Your telemetry.** The traces, logs, and metrics your apps send. They can hold data about your own users, such as user ids.
  We keep them for your project's retention, which your plan caps: Free 14 days, Team 30, Business 90, Enterprise up to 400.
  Telemetry is backed up nightly to Azure storage, and those backups expire after 14 days.
- **Who can see it.** You, and the people and apps you let in. Each organization reads only its own data.
- **Billing.** Stripe runs checkout, the customer portal, invoices, and the usage meter. We never see your card number.
- **Email.** Resend sends our email, from updates.wizelens.com.
- **App notifications.** If you turn them on in the iPhone or iPad app, Apple delivers them. See
  [the apps](#the-iphone-ipad-and-apple-watch-apps) above for what they hold.
- **Breached-password check.** When you set a password, the first 5 characters of its hash go to Have I Been Pwned, so a known
  breached password is refused. The password itself never leaves the cloud.
- **Connected apps.** An AI app that signs in with OAuth reads only the projects you pick, until you remove it under
  Account → My apps. The audit log records every call it makes. What the app reads goes to the company that runs it (such
  as Anthropic, OpenAI, Google, or Microsoft) and is handled under that company's terms, not ours. A connected app can
  only read: it cannot change, delete, or send anything.
- **The audit log.** Changes to your organization, and who made them, are kept in its audit log.
- **Deleting.** You can delete your account. An owner can delete an organization, which deletes its projects, their
  telemetry, and its audit log.

## Who else handles data

For WizeLens Cloud at app.wizelens.com, these services handle data for us: Microsoft Azure (hosting, Central US), Cloudflare
(network and protection), Stripe (billing), Resend (email), Apple (app notifications, if you turn them on), OSV (package names
and versions), and Have I Been Pwned (password hash prefixes).

## When you contact us

If you email us, we keep your message and address so we can answer you. We do not add you to a mailing list.

## GitHub

The source code and issues live on GitHub. When you use GitHub, GitHub's own privacy policy applies.

## Selling or sharing data

We do not sell personal information. We share it only with the services listed above, and only to run the cloud for you.

## Your rights

You can ask what personal information we hold about you, ask us to correct it, or ask us to delete it. California residents
have these rights under the California Consumer Privacy Act, and we give them to everyone. We will not treat you differently
for asking. Email [privacy@wizelens.com](mailto:privacy@wizelens.com).

## Children

This site, the software, and the apps are made for software developers. They are not directed at children under 13, and we do not
knowingly collect information from them.

## Changes

If this policy changes, we will update it here and change the date at the top.

## Contact

WizeWorks LLC, Visalia, California. [privacy@wizelens.com](mailto:privacy@wizelens.com)
