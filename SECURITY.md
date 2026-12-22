# Security

## Reporting a vulnerability

Report it privately through **Security > Report a vulnerability** on this repository. Do not open a public issue for it. Leave out account names, TPIDs and other customer details.

## Data

- The extension runs only on `https://microsoftsales.crm.dynamics.com`. It reads and writes there with your own signed-in session and permissions.
- MSX data stays in your browser. Account lists are kept in the browser's storage for the MSX site. **Save offline copy** writes a file with opportunity data to your PC: treat it as confidential.
- There is no telemetry.

## Network use

Besides MSX, the extension reads `latest.json` from this repository, at most every 6 hours while it is in use, to learn the latest version number. It sends nothing about you or your accounts, and it never loads code from the network.

The daily task runs the updater (`Update.ps1` on Windows, `update-mac.sh` on a Mac) as you, without administrator rights. It downloads the files of this repository's `main` branch and changes nothing unless:

- `latest.json` has a valid signature from the author's key. The public key is in the updater; the private key is not on GitHub.
- the version is newer than the installed one.
- every file matches its SHA-256 hash in the signed list.

`Uninstall.cmd`, or `install-mac.sh --uninstall` on a Mac, removes the task and the files.
