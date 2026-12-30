# Profile maintenance

The profile uses GitHub-native Markdown, local SVGs and three unmodified application captures from the portfolio. There are no externally hosted technology icons, inline scripts, embedded audio or demo links.

## Refresh

Use Node.js 22 or later:

```sh
npm ci --ignore-scripts
npm test
npm run update
```

A real refresh needs `GITHUB_TOKEN` in the environment. Do not paste tokens into commands, files or logs. GitHub Actions supplies its built-in token; no personal access token is required there. There is no sample/preview mode. Tests use mock responses in temporary directories outside the repository and clean up afterwards.

The workflow runs at minute 17 every six hours UTC, on manual dispatch, and when generator, dependency or workflow files change on `main`. It runs only in `ImRoniel/ImRoniel` on the default branch. Its only granted permission is job-scoped `contents: write`, needed to update generated assets and the Spotify README block.

Concurrent workflow runs are serialized. Checkout reads the current default branch when the job begins. Only changed generated paths are staged; identical results do not create commits. Generated paths do not match the push filter. Pushes use the built-in token, which also prevents recursive push workflows. A simultaneous human push causes an ordinary non-fast-forward rejection; the next run starts from the new default branch. There is no force push, reset or automatic conflict resolution.

## Data and failure behavior

- Public repos: the current count of public repositories owned by ImRoniel, including forks.
- Commit contributions and PR contributions: GitHub's contribution counts for the collection's past-year window, not lifetime totals or a count of every Git commit.
- Contributions: GitHub's calendar total for the same window, including contribution types beyond commits and pull requests. Visibility depends on GitHub and the token's access.
- The snapshot date is embedded in statistics. Failed refreshes leave that date unchanged.
- All required counts and calendar totals are checked. Null values, GraphQL errors and incomplete calendars do not become zero.
- GitHub request failures preserve existing graphics. Transient server/network failures get bounded retries.
- Every output SVG is parsed before any GitHub graphic is replaced. Writes use a same-directory temporary file and atomic rename. A local lock refuses concurrent updater processes.
- GitHub and Spotify are handled independently. GitHub failures are reported as workflow failures after any independent Spotify visibility change is saved.
- The snake chooses nearby active contribution cells, travels through adjacent grid positions and fades each active cell at its first visit. Cells return gently at the end. Its route depends on contribution data.
- Reduced motion shows the full static contribution grid. Hero roles and original logo remain readable when animation is disabled.
- The collapsed graph shows weekly totals; the isometric calendar shows daily counts. Neither adds another summary metric.

If a local process is forcibly terminated, it may leave `.profile-update.lock`. Confirm no updater is running before manually removing that empty directory. Test artifacts never belong in `assets/`.

## Optional Spotify

Keep the existing repository secret names:

- `SPOTIFY_CLIENT_ID`
- `SPOTIFY_CLIENT_SECRET`
- `SPOTIFY_REFRESH_TOKEN`

Authorize `user-read-recently-played`. The integration intentionally uses **recently played**, with the actual playback timestamp in UTC. It never claims to be currently playing: a six-hour snapshot cannot establish live playback.

Without a complete configuration, an empty playback history, an expired token or a provider failure, the README section is absent. Missing configuration or empty history also removes `music.svg`; a temporary provider failure retains the last valid file but removes its README reference. Do not remove the two Spotify marker comments.

Playback metadata becomes public, including in Git history. No audio, album art or credentials are fetched or stored. Removing secrets and manually refreshing hides the section; it cannot erase previously committed listening metadata. Spotify errors never block GitHub refreshes.

## Visual sources

Original R and red-star paths are preserved from the original `hero.svg` and `phone.svg`. Desktop dimensions changed from 960 × 430 to 960 × 312 (27.4% shorter); mobile is separately composed at 390 × 392.

The following existing portfolio captures are stored unchanged under `assets/projects/`:

- [LeafCheck AI](https://imroniel.vercel.app/figma/26fe90ad20afbcdf.png): mobile home, including its original sensor-unavailable state.
- [AquaRoute](https://imroniel.vercel.app/figma/97a50c119c83e9d3.png): Android home, presented as a development capture; displayed counters are not claims about usage.
- [CareSync](https://imroniel.vercel.app/figma/bb9ffaf4e777a9c3.png): public landing page captured locally, with no patient records or credentials.

Project technology descriptions were checked against their public repository READMEs/manifests. Scripts has no README at review time; its public tree includes `mern.sh` and `figbrief.sh`. Project contribution descriptions retain the existing profile's statements and the owner's confirmed CareSync leadership.

The initial redesigned graphics use the valid automated snapshot in commit `44ece6a` (2026-12-30), cross-checked with actual daily counts from GitHub's public contribution calendar on the same date. The 486 contributions agree. No example counts were used. Subsequent refreshes use GraphQL exclusively.

## Review and publishing

Render the README through GitHub's Markdown API with `mode: gfm` and `context: ImRoniel/ImRoniel`, then view that returned HTML with GitHub Markdown styles and the local SVGs as images. This preserves the picture structure found in the live repository's README HTML. The API's `markdown` mode inserts image links inside pictures and breaks responsive source selection; do not use that mode for this preview. Explicit line breaks share a source line to avoid duplicate breaks in GFM. GitHub's final page chrome, caching and browser-specific SVG behavior still require a post-publication check.

Before publishing, run `npm test`, `node --check scripts/update.mjs`, `git diff --check` and `actionlint .github/workflows/profile.yml`. Review local image references, XML, both themes, reduced motion, expanded disclosures and narrow widths.

**Nothing should be committed, pushed or merged until the owner approves the local result.** After approval:

1. Fetch origin again and review changes since the redesign base, especially automated graphic updates.
2. Stage only the reviewed profile, assets, scripts, dependency files and workflow; create the approved commit on `redesign/minimal-neofetch-v2`.
3. Push that branch explicitly and open a pull request to `main`. Publishing occurs when the approved pull request is merged into the profile repository's default branch.
4. Confirm Actions is allowed to write repository contents and branch rules permit generated-asset updates. Do not bypass protection rules.
5. Run the workflow manually after merge, inspect its result, and verify the actual profile on desktop and mobile.

References: [GitHub workflow triggering](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow), [Spotify recently played](https://developer.spotify.com/documentation/web-api/reference/get-recently-played).
