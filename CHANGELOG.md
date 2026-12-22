# Changelog

What changed in the MSX dashboard extension, newest first.

## 2.4 (2026-12-22)

### New features

- **Mac installer.** `install-mac.sh` sets up the extension on a Mac, with the same signed daily updates as on Windows.

### Changes

- **New project name.** The project on GitHub is now MSX-GBB-Dashboard-Extension. Installed copies keep their folder and account lists, and move to the new address with this version.

## 2.3 (2026-12-22)

### New features

- **Automatic updates on Windows.** `Install.cmd` adds a daily task that installs new versions. Each version is signed, and a file that does not match the signature is refused.
- **Update messages.** The dashboard says what changed after an update, and says when a new version is available if it was installed without the updater.

### Bug fixes

- **Sign-in from a signed-out browser.** The button now opens the Microsoft sign-in page instead of an HTTP 401 error, and the dashboard opens after the sign-in.
- **Refreshing the page** brings the dashboard back with the same tab, filters, selection and unfinished update.
