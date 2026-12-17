import test from "node:test";
import assert from "node:assert/strict";

import {
  CopilotUsageError,
  GITHUB_COPILOT_USER_ENDPOINT,
  normalizeCopilotUsage,
  readGrantToken
} from "../usage.js";
import { apply } from "../index.js";

const FIXED_NOW = new Date("2026-12-15T05:42:25.000Z");

function samplePayload(overrides = {}) {
  return {
    copilot_plan: "business",
    access_type_sku: "copilot_for_business_seat_quota",
    token_based_billing: true,
    quota_reset_date_utc: "2027-01-01T00:00:00.000Z",
    quota_snapshots: {
      premium_interactions: {
        quota_id: "premium_interactions",
        credits_used: 6840,
        entitlement: 10000,
        remaining: 3159,
        percent_remaining: 31.5,
        unlimited: false,
        has_quota: true,
        overage_permitted: true,
        overage_count: 0
      }
    },
    ...overrides
  };
}

test("normalizes the GitHub Copilot AI credits snapshot", () => {
  const usage = normalizeCopilotUsage(samplePayload(), FIXED_NOW);

  assert.equal(usage.used, 6840);
  assert.equal(usage.total, 10000);
  assert.equal(usage.remaining, 3159);
  assert.equal(usage.percentUsed, 68.4);
  assert.equal(usage.percentRemaining, 31.5);
  assert.equal(usage.unlimited, false);
  assert.equal(usage.hasQuota, true);
  assert.equal(usage.overagePermitted, true);
  assert.equal(usage.plan, "business");
  assert.equal(usage.accessTypeSku, "copilot_for_business_seat_quota");
  assert.equal(usage.tokenBasedBilling, true);
  assert.equal(usage.resetAt, "2027-01-01T00:00:00.000Z");
  assert.equal(usage.fetchedAt, "2026-12-15T05:42:25.000Z");
  assert.deepEqual(Object.keys(usage).sort(), [
    "accessTypeSku",
    "fetchedAt",
    "hasQuota",
    "overageCount",
    "overagePermitted",
    "percentRemaining",
    "percentUsed",
    "plan",
    "remaining",
    "resetAt",
    "tokenBasedBilling",
    "total",
    "unlimited",
    "used"
  ]);
});

test("finds the credits snapshot by quota_id and falls back to date-only reset", () => {
  const raw = {
    quota_reset_date: "2027-01-01",
    quota_snapshots: {
      other: {
        quota_id: "premium_interactions",
        credits_used: 12,
        entitlement: 100,
        unlimited: true
      }
    }
  };
  const usage = normalizeCopilotUsage(raw, FIXED_NOW);

  assert.equal(usage.used, 12);
  assert.equal(usage.total, 100);
  assert.equal(usage.remaining, 88);
  assert.equal(usage.unlimited, true);
  assert.equal(usage.resetAt, "2027-01-01T00:00:00.000Z");
});

test("rejects a payload with no AI credits snapshot", () => {
  assert.throws(
    () => normalizeCopilotUsage({ quota_snapshots: { other: { quota_id: "chat" } } }, FIXED_NOW),
    (error) => error instanceof CopilotUsageError && error.code === "quota_unavailable"
  );
});

test("rejects an incomplete AI credits snapshot", () => {
  assert.throws(
    () => normalizeCopilotUsage({ quota_snapshots: { premium_interactions: { credits_used: 1 } } }, FIXED_NOW),
    (error) => error instanceof CopilotUsageError && error.code === "invalid_response"
  );
});

test("reads the OAuth token only from a grant record", () => {
  assert.equal(readGrantToken({ kind: "grant", payload: { refresh: "ghu_test" } }), "ghu_test");
  assert.equal(readGrantToken({ kind: "grant", payload: {} }), undefined);
  assert.equal(readGrantToken({ kind: "reference", payload: { refresh: "ghu_test" } }), undefined);
  assert.equal(readGrantToken(null), undefined);
});

test("registers the usage route and returns normalized live data", async () => {
  let route;
  const credentials = {
    async readRecord(key) {
      return key === "llm-pi-ai/github-copilot"
        ? { kind: "grant", payload: { refresh: "ghu_test" } }
        : undefined;
    }
  };
  const ctx = {
    get(name) {
      return name === "credentials" ? credentials : undefined;
    },
    inject(deps, callback) {
      assert.deepEqual(deps, ["connection"]);
      callback({
        effect(fn) {
          fn();
        },
        connection: {
          fetch: {
            register(next) {
              route = next;
              return () => {};
            }
          }
        }
      });
    },
    logger: { error() {} }
  };

  apply(ctx);
  assert.equal(route.path, "/api/github-copilot-credits/usage");
  assert.deepEqual(route.methods, ["GET"]);
  assert.equal(route.requestBody, "buffered");

  const originalFetch = globalThis.fetch;
  let seen;
  globalThis.fetch = async (url, init) => {
    seen = { url, init };
    return new Response(JSON.stringify(samplePayload()), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };
  try {
    const response = await route.fetch();
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.value.used, 6840);
    assert.equal(body.value.total, 10000);
    assert.equal(body.value.resetAt, "2027-01-01T00:00:00.000Z");
    assert.equal(seen.url, GITHUB_COPILOT_USER_ENDPOINT);
    assert.equal(seen.init.headers.Authorization, "Bearer ghu_test");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("maps a rejected GitHub credential to auth_failed", async () => {
  let route;
  const ctx = {
    get() {
      return {
        async readRecord() {
          return { kind: "grant", payload: { refresh: "ghu_expired" } };
        }
      };
    },
    inject(deps, callback) {
      callback({
        effect(fn) {
          fn();
        },
        connection: {
          fetch: {
            register(next) {
              route = next;
              return () => {};
            }
          }
        }
      });
    },
    logger: { error() {} }
  };
  apply(ctx);

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("{}", { status: 401 });
  try {
    const response = await route.fetch();
    const body = await response.json();
    assert.equal(response.status, 401);
    assert.equal(body.ok, false);
    assert.equal(body.error.code, "auth_failed");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
