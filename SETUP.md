# ImRoniel profile review

The ZIP contains the profile repository files at the root. The separate HTML preview embeds example activity. No example activity is included in the initial public-facing assets.

After approval, merge only the included paths into ImRoniel/ImRoniel on its default branch. Preserve unrelated files. Review any existing workflow with the same name first. The workflow runs when its script or workflow file changes, manually, and at minute 17 every six hours UTC. It needs Actions enabled and permission to push generated SVGs to the default branch. Branch rules may block that push. No personal access token is required.

The statistics show current public repository count and GitHub contribution totals from the past year. The snake follows the daily grid. Its route is decorative. The line chart uses weekly totals. The calendar uses daily counts. If GitHub restricts data, totals can differ from the signed-in account view.

Spotify is optional. Only enable if you want the last played track and artist public in the repository and its commit history. Set Actions repository secrets SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET and SPOTIFY_REFRESH_TOKEN for a Spotify app authorized with user-read-recently-played. Never commit credentials. Run the workflow manually after adding or removing secrets. This is a periodic snapshot, not live playback. If Spotify authorization expires, reconnect and update the secret.

For local testing with Node 22, run node scripts/update.mjs --preview in a disposable copy only. It replaces generated files with illustrative data. The scheduled job does not use that option. Technology icons are externally hosted, with names alongside them. GitHub controls page styling, image caching and motion preferences.
