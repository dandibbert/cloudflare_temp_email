# Fork-specific changes / Fork 定制记录

Upstream release notes: [English](CHANGELOG.md) · [简体中文](CHANGELOG.ZH-CN.md).
Fork-specific notes live here so upstream language changes do not repeatedly conflict.

## 2026-12-26 — upstream v1.16.0 merge

- Preserve fork rejection rules (sender-domain and header matching, trusted authentication service, decoded subject/body keyword blocking, fail-closed checks before storage and forwarding).
- Preserve verification-code copy buttons on private bound-mailbox Telegram notifications, with fallback for older Bot APIs and localized labels. Continue notifying other recipients after a failed send.
- Use upstream Web Push with the existing early recipient lookup; do not notify deleted original mail.
- Preserve the existing upstream-sync and deployment configuration.

## Earlier fork changes

- [Previous Chinese changelog](https://github.com/dandibbert/cloudflare_temp_email/blob/47c62023b762bf91df32060574bd61fe287b42ec/CHANGELOG.md)
- [Previous English changelog](https://github.com/dandibbert/cloudflare_temp_email/blob/47c62023b762bf91df32060574bd61fe287b42ec/CHANGELOG_EN.md)
