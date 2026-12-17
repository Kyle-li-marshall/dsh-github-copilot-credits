import {
  CopilotUsageError,
  GITHUB_COPILOT_HEADERS,
  GITHUB_COPILOT_USER_ENDPOINT,
  normalizeCopilotUsage,
  readGrantToken
} from "./usage.js";

const PLUGIN_NAME = "github-copilot-credits";
const GRANT_RECORD_KEY = "llm-pi-ai/github-copilot";
const TOKEN_REFERENCE = "GITHUB_COPILOT_OAUTH_TOKEN";

function jsonResponse(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

/**
 * The credentials service is the authoritative source: the GitHub Copilot
 * provider stores its long-lived OAuth token as a grant record, and also
 * mirrors it into the documented GITHUB_COPILOT_OAUTH_TOKEN reference. The
 * process environment is the last fallback for a deployment that only sets
 * the reference in its launch environment.
 */
async function resolveOAuthToken(ctx) {
  const credentials = ctx.get("credentials");
  if (credentials !== undefined) {
    try {
      const record = await credentials.readRecord(GRANT_RECORD_KEY);
      const token = readGrantToken(record);
      if (token !== undefined) return token;
    } catch {
      // Fall through to the reference for an older provider or a missing store.
    }
    try {
      const hit = await credentials.resolve(TOKEN_REFERENCE);
      if (typeof hit?.value === "string" && hit.value.length > 0) return hit.value;
    } catch {
      // Fall through to the process environment.
    }
  }
  const fromEnvironment = process.env[TOKEN_REFERENCE];
  return typeof fromEnvironment === "string" && fromEnvironment.length > 0 ? fromEnvironment : undefined;
}

async function fetchUsage(ctx) {
  const token = await resolveOAuthToken(ctx);
  if (token === undefined) {
    throw new CopilotUsageError(
      "not_signed_in",
      "No GitHub Copilot sign-in was found. Sign in to GitHub Copilot first.",
      401
    );
  }

  let response;
  try {
    response = await fetch(GITHUB_COPILOT_USER_ENDPOINT, {
      headers: {
        ...GITHUB_COPILOT_HEADERS,
        Authorization: `Bearer ${token}`
      },
      signal: AbortSignal.timeout(15_000)
    });
  } catch (error) {
    if (error?.name === "TimeoutError" || error?.name === "AbortError") {
      throw new CopilotUsageError("upstream_timeout", "GitHub did not respond in time.", 504);
    }
    throw new CopilotUsageError("upstream_unreachable", "Could not reach GitHub to read Copilot usage.", 502);
  }

  if (!response.ok) {
    if (response.status === 401) {
      throw new CopilotUsageError(
        "auth_failed",
        "GitHub rejected the stored Copilot credential. Sign in again.",
        401
      );
    }
    if (response.status === 403 || response.status === 429) {
      const remaining = response.headers.get("x-ratelimit-remaining");
      if (response.status === 429 || remaining === "0") {
        throw new CopilotUsageError("rate_limited", "GitHub rate-limited the Copilot usage request.", 503);
      }
      throw new CopilotUsageError(
        "auth_failed",
        "GitHub rejected the stored Copilot credential. Sign in again.",
        401
      );
    }
    throw new CopilotUsageError(
      "github_error",
      `GitHub returned HTTP ${response.status} while reading Copilot usage.`,
      502
    );
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new CopilotUsageError("invalid_response", "GitHub returned an invalid usage response.", 502);
  }
  return normalizeCopilotUsage(payload);
}

function publicError(error) {
  if (error instanceof CopilotUsageError) {
    return { status: error.status, code: error.code, message: error.message };
  }
  return {
    status: 500,
    code: "internal_error",
    message: "Unexpected error while reading GitHub Copilot usage."
  };
}

export function apply(ctx) {
  const fetchAction = async () => {
    try {
      return jsonResponse(200, { ok: true, value: await fetchUsage(ctx) });
    } catch (error) {
      const failure = publicError(error);
      if (
        failure.status >= 500 &&
        !(error instanceof CopilotUsageError) &&
        ctx.logger !== undefined
      ) {
        ctx.logger.error(`${PLUGIN_NAME}: ${error instanceof Error ? error.message : String(error)}`);
      }
      return jsonResponse(failure.status, {
        ok: false,
        error: { code: failure.code, message: failure.message }
      });
    }
  };

  ctx.inject(["connection"], (connectionCtx) => {
    connectionCtx.effect(
      () => connectionCtx.connection.fetch.register({
        path: "/api/github-copilot-credits/usage",
        methods: ["GET"],
        requestBody: "buffered",
        fetch: fetchAction
      }),
      `${PLUGIN_NAME}: Web usage route`
    );
  });
}
