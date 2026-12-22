# MSX GBB dashboard extension

A browser extension for Microsoft Edge, Google Chrome and other Chromium browsers. It shows your MSX opportunities, deal teams, milestones, timeline notes and Security GBB updates in one dashboard, read live from MSX with your own sign-in.

You need your own access to MSX (`microsoftsales.crm.dynamics.com`). The extension gives no access of its own and contains no accounts or customer data. This is a personal project, not an official Microsoft product.

**[Download the latest version](https://github.com/AkramMSFT/MSX-GBB-Dashboard-Extension/archive/refs/heads/main.zip)** | [What changed](CHANGELOG.md) | [Security](SECURITY.md)

## Install on Windows

1. Download the ZIP with the link above and extract it.
2. Double-click `Install.cmd`. It copies the extension to `MSX-Dashboard-Extension` in your user folder and adds a daily update task. It needs no administrator rights. If Windows shows a warning about a downloaded file, choose **More info**, then **Run anyway**.
3. Open `edge://extensions` in Edge, or `chrome://extensions` in Chrome.
4. If an older **MSX dashboard** is listed, remove it. Your account lists are kept.
5. Turn on **Developer mode**, and leave it on.
6. Click **Load unpacked** and choose the `extension` folder that the installer shows. Its path is on your clipboard.
7. Pin **MSX dashboard** from the puzzle-piece icon in the toolbar.

Repeat steps 3 to 7 in each browser you use for MSX. You can delete the ZIP and the folder you extracted.

## Install on a Mac

Needs macOS 12 or later.

1. Download the ZIP with the link above. If your browser does not extract it, double-click it.
2. Open **Terminal**, paste this line and press Return. It needs no password. If you extracted the ZIP somewhere other than Downloads, change the path.

   ```bash
   bash ~/Downloads/MSX-GBB-Dashboard-Extension-main/install-mac.sh
   ```

   It copies the extension to `MSX-Dashboard-Extension` in your home folder and adds a daily update task. macOS may ask whether Terminal can open Downloads, and may say that a background item was added.
3. Open `edge://extensions` in Edge, or `chrome://extensions` in Chrome.
4. If an older **MSX dashboard** is listed, remove it. Your account lists are kept.
5. Turn on **Developer mode**, and leave it on.
6. Click **Load unpacked**, press `Command+Shift+G`, paste the folder path (it is on your clipboard), press Return and click **Select**.
7. Pin **MSX dashboard** from the puzzle-piece icon in the toolbar.

Repeat steps 3 to 7 in each browser you use for MSX. Safari and Firefox are not supported.

## First use

1. Click the **MSX dashboard** button, or press `Alt+Shift+M` (`Option+Shift+M` on a Mac). Sign in to MSX if asked; the dashboard opens by itself afterwards.
2. Paste the TPIDs of your accounts, one per line, and click **Save and load**. Change the list any time with **My accounts**.
3. In the **Supporting** tab, add accounts you help with but do not own. They stay out of your own totals.

Each browser keeps its own lists.

## Update

| Installed with | What happens |
|---|---|
| The installer | A daily task installs new versions. The extension restarts itself the next time you open or refresh the dashboard, and the dashboard says what changed. |
| The ZIP only | The dashboard says when a new version is available. Download the ZIP, extract it over the same folder, and open the dashboard. |

If the dashboard says the automatic update did not work, download the ZIP and run the installer again. The reason is in `update.log` in the `MSX-Dashboard-Extension` folder.

To update at once on Windows, right-click `Update.ps1` in that folder and choose **Run with PowerShell**. On a Mac, run `bash ~/MSX-Dashboard-Extension/update-mac.sh` in Terminal.

## What it changes in MSX

Only what you click, as you, with your own permissions:

| Action | What it does |
|---|---|
| Add GBB update | Posts a `Security GBB Update - DD/MM/YYYY` note on an opportunity, after a preview |
| Add the same GBB update | Posts one note to each opportunity you tick, after a preview of the note and the list |
| Add me to the deal team | Adds you to an opportunity's deal team, after you confirm. It never removes anyone |

## Remove

On Windows, run `Uninstall.cmd` from the ZIP. On a Mac, run `bash ~/Downloads/MSX-GBB-Dashboard-Extension-main/install-mac.sh --uninstall`. Then remove **MSX dashboard** on the extensions page of each browser.

## Files

| File | Purpose |
|---|---|
| `extension/` | The extension |
| `Install.cmd`, `Uninstall.cmd`, `Install.ps1` | Setup and removal on Windows |
| `install-mac.sh` | Setup and removal on a Mac |
| `Update.ps1`, `update-mac.sh` | The updaters that the daily task runs |
| `latest.json`, `latest.json.sig` | The current version, the hash of each file, and the signature |
| `tests/` | Tests of the published files and the updaters |
