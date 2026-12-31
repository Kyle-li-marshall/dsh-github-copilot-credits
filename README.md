# GitHub Copilot AI credits

Shows the AI credits used in the current GitHub Copilot billing cycle in DeepSeek Harness, matching the GitHub Copilot usage dashboard.

## Where it appears

A compact row in the sidebar footer, styled like the existing **余额** / **今日** rows, shows:

- **Copilot** on the left
- `6,840 / 10,000 AI credits` on the right
- full usage and reset details in the hover tooltip

Open **Settings → Copilot AI credits** for the detailed view, which shows the same figures GitHub reports:

- used / total AI credits for the current cycle
- the cycle usage bar
- the reset date and number of days remaining

Data comes live from GitHub's Copilot user endpoint using the GitHub Copilot OAuth credential already stored by DSH's Copilot provider. The OAuth token is never sent to the browser or written into the plugin.

Use **Refresh** to ask GitHub for the latest values. The sidebar and Settings share the same usage state. The plugin also checks quietly every 60 seconds while the window is visible and catches up when the window becomes visible, regains focus, or comes back online. The shared snapshot, including its "Synced from GitHub at" time, is only updated when the usage or reset data differs from the previous response; an unchanged check does not re-render the interface. If the GitHub Copilot account is not signed in, the page explains how to sign in from **Settings → GitHub Copilot**.

## Notes

- Supports DSH `^0.3.0-rc.2 || ^0.4.0-rc.2`. Version 0.1.2 fixes the stale compatibility declaration that blocked loading after upgrading to DSH 0.4.0-rc.2; no version exemption is needed.
- Requires a signed-in GitHub Copilot provider (`llm-pi-ai/github-copilot`) or `GITHUB_COPILOT_OAUTH_TOKEN`.
- Only the normalized usage numbers leave the Host plugin: credits used, entitlement, remaining, reset date, and plan metadata. Credentials and account identity are not exposed.
- The plugin has no configuration. The sidebar row and the Settings page read the same shared, automatically refreshed usage state; the last good values stay visible if a refresh fails.
