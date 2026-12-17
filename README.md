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

Use **Refresh** to read the latest values from GitHub. If the GitHub Copilot account is not signed in, the page explains how to sign in from **Settings → GitHub Copilot**.

## Notes

- Requires a signed-in GitHub Copilot provider (`llm-pi-ai/github-copilot`) or `GITHUB_COPILOT_OAUTH_TOKEN`.
- Only the normalized usage numbers leave the Host plugin: credits used, entitlement, remaining, reset date, and plan metadata. Credentials and account identity are not exposed.
- The plugin has no configuration. The sidebar row loads usage when the app starts; the Settings page loads on open, and **Refresh** reads the latest values from GitHub.
