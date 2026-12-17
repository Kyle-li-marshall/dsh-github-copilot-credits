/**
 * Pure normalization of the GitHub Copilot user endpoint used by the
 * Copilot usage dashboard. Keeping the shape handling here makes the host
 * route small and lets the normalization be tested without the network.
 */

export const GITHUB_COPILOT_USER_ENDPOINT = "https://api.github.com/copilot_internal/user";

export const GITHUB_COPILOT_HEADERS = Object.freeze({
  Accept: "application/json",
  "User-Agent": "GitHubCopilotChat/0.35.0",
  "Editor-Version": "vscode/1.107.0",
  "Editor-Plugin-Version": "copilot-chat/0.35.0",
  "Copilot-Integration-Id": "vscode-chat"
});

export class CopilotUsageError extends Error {
  constructor(code, message, status = 502) {
    super(message);
    this.name = "CopilotUsageError";
    this.code = code;
    this.status = status;
  }
}

function finiteNumber(value, fallback = null) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function normalizeResetAt(utc, date) {
  if (typeof utc === "string" && Number.isFinite(Date.parse(utc))) {
    return new Date(utc).toISOString();
  }
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return `${date}T00:00:00.000Z`;
  }
  return null;
}

/**
 * The long-lived GitHub OAuth token stored by the Copilot credential plugin.
 * @param {unknown} record - the credential record returned by the credentials service.
 * @returns {string | undefined} the token, when the record is a grant.
 */
export function readGrantToken(record) {
  if (record === null || typeof record !== "object" || record.kind !== "grant") return undefined;
  const refresh = record.payload?.refresh;
  return typeof refresh === "string" && refresh.length > 0 ? refresh : undefined;
}

/**
 * Find the AI credits snapshot. `premium_interactions` is the quota id the
 * GitHub Copilot usage dashboard reports for AI credits.
 * @param {unknown} snapshots - the quota_snapshots object from GitHub.
 * @returns {Record<string, any> | undefined}
 */
function findCreditsSnapshot(snapshots) {
  if (snapshots === null || typeof snapshots !== "object") return undefined;
  const direct = snapshots.premium_interactions;
  if (direct !== null && typeof direct === "object") return direct;
  for (const snapshot of Object.values(snapshots)) {
    if (snapshot !== null && typeof snapshot === "object" && snapshot.quota_id === "premium_interactions") {
      return snapshot;
    }
  }
  return undefined;
}

/**
 * Convert the raw GitHub user response into the small, token-free shape the
 * web client displays.
 * @param {unknown} raw - parsed JSON from api.github.com/copilot_internal/user.
 * @param {Date | string | number} [now] - injection seam for deterministic tests.
 */
export function normalizeCopilotUsage(raw, now = new Date()) {
  if (raw === null || typeof raw !== "object") {
    throw new CopilotUsageError("invalid_response", "GitHub returned an unexpected usage response.");
  }

  const snapshot = findCreditsSnapshot(raw.quota_snapshots);
  if (snapshot === undefined) {
    throw new CopilotUsageError("quota_unavailable", "This GitHub Copilot account does not report an AI credits quota.");
  }

  const fetchTime = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(fetchTime.getTime())) {
    throw new TypeError("normalizeCopilotUsage: now must be a valid date");
  }

  const used = finiteNumber(snapshot.credits_used);
  const total = finiteNumber(snapshot.entitlement);
  if (used === null || total === null) {
    throw new CopilotUsageError("invalid_response", "GitHub returned an incomplete AI credits quota.");
  }

  const percentRemaining = finiteNumber(snapshot.percent_remaining);
  const remaining = finiteNumber(snapshot.remaining, Math.max(0, total - used));
  const percentUsed = total > 0 ? (used / total) * 100 : null;

  return {
    used,
    total,
    remaining,
    percentUsed,
    percentRemaining: percentRemaining ?? (total > 0 ? (remaining / total) * 100 : null),
    unlimited: snapshot.unlimited === true,
    hasQuota: snapshot.has_quota !== false,
    overageCount: finiteNumber(snapshot.overage_count, 0),
    overagePermitted: snapshot.overage_permitted === true,
    plan: typeof raw.copilot_plan === "string" ? raw.copilot_plan : null,
    accessTypeSku: typeof raw.access_type_sku === "string" ? raw.access_type_sku : null,
    tokenBasedBilling: raw.token_based_billing === true,
    resetAt: normalizeResetAt(raw.quota_reset_date_utc, raw.quota_reset_date),
    fetchedAt: fetchTime.toISOString()
  };
}
