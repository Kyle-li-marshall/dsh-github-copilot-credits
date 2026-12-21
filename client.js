window.__ModuleLoader__.load({
  id: "dsh-github-copilot-credits",
  factory: (require) => {
    const React = require("react");
    const h = React.createElement;
    const { useEffect, useSyncExternalStore } = React;

    const NS = "github-copilot-credits";
    const API = "/api/github-copilot-credits/usage";
    const NUMBER_LOCALE = { en: "en-US", zh: "zh-CN" };

    const EN = {
      sectionLabel: "Copilot AI credits",
      sidebarLabel: "Copilot",
      title: "Usage",
      cardTitle: "Usage this cycle",
      infoLabel: "About AI credits",
      infoTooltip: "AI credits show how much of your GitHub Copilot allowance you have used in the current billing cycle, as reported by GitHub.",
      resetsIn: "Resets in {days} days on {date} UTC",
      resetsInOne: "Resets in 1 day on {date} UTC",
      resetsOn: "Resets on {date} UTC",
      resetUnknown: "Reset date unavailable",
      amount: "{used} / {total} AI credits",
      unlimited: "Unlimited AI credits",
      progressLabel: "Share of AI credits used this cycle",
      loading: "Loading usage from GitHub…",
      refresh: "Refresh",
      refreshing: "Refreshing…",
      synced: "Synced from GitHub at {time}",
      syncedNoTime: "Synced from GitHub",
      retry: "Try again",
      notSignedIn: "No GitHub Copilot sign-in was found. Sign in from Settings → GitHub Copilot, then try again.",
      authFailed: "GitHub rejected the stored Copilot credential. Sign in again from Settings → GitHub Copilot.",
      quotaUnavailable: "This GitHub account does not report an AI credits quota.",
      rateLimited: "GitHub rate-limited the usage request. Try again shortly.",
      upstreamTimeout: "GitHub did not respond in time. Try again.",
      networkError: "Could not reach GitHub. Check your network connection and try again.",
      requestFailed: "Could not load usage from GitHub."
    };

    const ZH = {
      sectionLabel: "Copilot AI credits",
      sidebarLabel: "Copilot",
      title: "用量",
      cardTitle: "本周期用量",
      infoLabel: "关于 AI credits",
      infoTooltip: "AI credits 表示当前计费周期内已使用的 GitHub Copilot 额度，数据直接来自 GitHub。",
      resetsIn: "将在 {days} 天后于 {date} UTC 重置",
      resetsInOne: "将在 1 天后于 {date} UTC 重置",
      resetsOn: "将于 {date} UTC 重置",
      resetUnknown: "暂无法获取重置日期",
      amount: "{used} / {total} AI credits",
      unlimited: "AI credits 无上限",
      progressLabel: "本周期已使用的 AI credits 比例",
      loading: "正在从 GitHub 加载用量…",
      refresh: "刷新",
      refreshing: "刷新中…",
      synced: "已于 {time} 从 GitHub 同步",
      syncedNoTime: "已从 GitHub 同步",
      retry: "重试",
      notSignedIn: "未找到 GitHub Copilot 登录凭据。请先在“设置 → GitHub Copilot”中登录，然后重试。",
      authFailed: "GitHub 拒绝了已保存的 Copilot 凭据。请在“设置 → GitHub Copilot”中重新登录。",
      quotaUnavailable: "此 GitHub 账户未返回 AI credits 配额信息。",
      rateLimited: "GitHub 限制了用量请求的频率，请稍后重试。",
      upstreamTimeout: "GitHub 响应超时，请重试。",
      networkError: "无法连接 GitHub，请检查网络连接后重试。",
      requestFailed: "无法从 GitHub 加载用量信息。"
    };

    let localeRuntime;

    function localeSubscribe(listener) {
      return localeRuntime === undefined ? () => {} : localeRuntime.subscribe(listener);
    }

    function localeSnapshot() {
      return localeRuntime?.getSnapshot().revision ?? 0;
    }

    function zeroSnapshot() {
      return 0;
    }

    function useLocaleRevision() {
      useSyncExternalStore(localeSubscribe, localeSnapshot, zeroSnapshot);
    }

    function activeLocale() {
      return localeRuntime?.getSnapshot().active === "zh" ? "zh" : "en";
    }

    function text(key, params) {
      const dictionary = activeLocale() === "zh" ? ZH : EN;
      const template = dictionary[key] ?? EN[key] ?? key;
      if (params === undefined) return template;
      return template.replace(/\{([^}]+)\}/g, (match, name) => (
        name in params ? String(params[name]) : match
      ));
    }

    function requestError(code, message) {
      const error = new Error(message);
      error.code = code;
      return error;
    }

    async function performUsageRequest() {
      let response;
      try {
        response = await fetch(API, {
          method: "GET",
          headers: { accept: "application/json" },
          cache: "no-store"
        });
      } catch {
        throw requestError("network", "Could not reach the DSH host.");
      }

      let payload;
      try {
        payload = await response.json();
      } catch {
        throw requestError("invalid_response", `GitHub Copilot usage request failed (HTTP ${response.status}).`);
      }

      if (!response.ok || payload?.ok !== true) {
        const failure = payload?.error;
        throw requestError(
          typeof failure?.code === "string" ? failure.code : "request_failed",
          typeof failure?.message === "string" && failure.message.length > 0
            ? failure.message
            : `GitHub Copilot usage request failed (HTTP ${response.status}).`
        );
      }

      const usage = payload.value;
      if (
        usage === null ||
        typeof usage !== "object" ||
        typeof usage.used !== "number" ||
        typeof usage.total !== "number"
      ) {
        throw requestError("invalid_response", "The usage response was incomplete.");
      }
      return usage;
    }

    const AUTO_REFRESH_MS = 60_000;

    let inflightRequest;
    let usageState = { status: "loading", usage: null, error: null };
    let usageRequestId = 0;
    let lastAttemptAt = 0;
    const usageListeners = new Set();

    function getUsageSnapshot() {
      return usageState;
    }

    function subscribeUsage(listener) {
      usageListeners.add(listener);
      return () => {
        usageListeners.delete(listener);
      };
    }

    function publishUsage(next) {
      usageState = next;
      for (const listener of usageListeners) listener();
    }

    function sameUsageValues(current, next) {
      if (current === next) return true;
      if (current === null || next === null) return false;
      const keys = new Set([...Object.keys(current), ...Object.keys(next)]);
      keys.delete("fetchedAt");
      for (const key of keys) {
        if (!Object.is(current[key], next[key])) return false;
      }
      return true;
    }

    function requestUsage() {
      if (inflightRequest === undefined) {
        inflightRequest = performUsageRequest().finally(() => {
          inflightRequest = undefined;
        });
      }
      return inflightRequest;
    }

    function startUsageRequest({ silent = false } = {}) {
      const quiet = silent && usageState.usage !== null;
      const id = ++usageRequestId;
      lastAttemptAt = Date.now();
      if (!quiet) {
        publishUsage({ status: "loading", usage: usageState.usage, error: null });
      }
      return requestUsage().then(
        (nextUsage) => {
          if (usageRequestId !== id) return;
          const previous = usageState;
          const unchanged = sameUsageValues(previous.usage, nextUsage);
          if (unchanged && previous.status === "ready" && previous.error === null) return;
          publishUsage({
            status: "ready",
            usage: unchanged ? previous.usage : nextUsage,
            error: null
          });
        },
        (cause) => {
          if (usageRequestId !== id) return;
          const previous = usageState;
          const nextError = {
            code: typeof cause?.code === "string" ? cause.code : "request_failed",
            message: cause instanceof Error ? cause.message : String(cause)
          };
          if (
            previous.status === "error" &&
            previous.error?.code === nextError.code &&
            previous.error?.message === nextError.message
          ) {
            return;
          }
          publishUsage({
            status: "error",
            usage: previous.usage,
            error: nextError
          });
        }
      );
    }

    function loadUsage() {
      return startUsageRequest({ silent: false });
    }

    function refreshUsageIfStale(maxAgeMs = AUTO_REFRESH_MS) {
      if (inflightRequest !== undefined) return inflightRequest;
      if (lastAttemptAt !== 0 && Date.now() - lastAttemptAt < maxAgeMs) return undefined;
      return startUsageRequest({ silent: usageState.usage !== null });
    }

    function clampPercent(value) {
      return Math.min(100, Math.max(0, value));
    }

    function formatNumber(value, locale) {
      if (typeof value !== "number" || !Number.isFinite(value)) return "—";
      return new Intl.NumberFormat(NUMBER_LOCALE[locale] ?? NUMBER_LOCALE.en, {
        maximumFractionDigits: Number.isInteger(value) ? 0 : 2
      }).format(value);
    }

    function formatResetText(resetAt, locale) {
      if (typeof resetAt !== "string") return text("resetUnknown");
      const reset = new Date(resetAt);
      if (!Number.isFinite(reset.getTime())) return text("resetUnknown");

      const date = new Intl.DateTimeFormat(NUMBER_LOCALE[locale] ?? NUMBER_LOCALE.en, {
        timeZone: "UTC",
        year: "numeric",
        month: locale === "zh" ? "long" : "short",
        day: "numeric"
      }).format(reset);
      const days = Math.ceil((reset.getTime() - Date.now()) / 86_400_000);
      if (days > 0) {
        return text(locale === "en" && days === 1 ? "resetsInOne" : "resetsIn", { days, date });
      }
      return text("resetsOn", { date });
    }

    function formatSyncTime(fetchedAt, locale) {
      const fetched = new Date(fetchedAt);
      if (!Number.isFinite(fetched.getTime())) return null;
      return new Intl.DateTimeFormat(NUMBER_LOCALE[locale] ?? NUMBER_LOCALE.en, {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      }).format(fetched);
    }

    function localizedErrorMessage(error) {
      const code = typeof error?.code === "string" ? error.code : "";
      switch (code) {
        case "not_signed_in":
          return text("notSignedIn");
        case "auth_failed":
          return text("authFailed");
        case "quota_unavailable":
          return text("quotaUnavailable");
        case "rate_limited":
          return text("rateLimited");
        case "upstream_timeout":
          return text("upstreamTimeout");
        case "upstream_unreachable":
        case "network":
          return text("networkError");
        case "github_error":
        case "invalid_response":
        case "request_failed":
        case "internal_error":
          return error?.message || text("requestFailed");
        default:
          return error?.message || text("requestFailed");
      }
    }

    const css = {
      section: {
        display: "flex",
        flexDirection: "column",
        gap: 18,
        width: "100%",
        maxWidth: 860,
        paddingBottom: 32,
        boxSizing: "border-box"
      },
      title: {
        margin: 0,
        fontSize: 22,
        lineHeight: "30px",
        fontWeight: 600,
        color: "var(--dsw-alias-label-primary)"
      },
      card: {
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "18px 24px",
        padding: "20px 24px",
        border: "1px solid var(--dsw-alias-border-l2)",
        borderRadius: 12,
        background: "var(--dsw-alias-bg-layer-1)",
        color: "var(--dsw-alias-label-primary)",
        boxSizing: "border-box"
      },
      cardBlock: {
        display: "block"
      },
      left: {
        flex: "1 1 280px",
        minWidth: 0
      },
      headingRow: {
        display: "flex",
        alignItems: "center",
        gap: 8
      },
      cardTitle: {
        margin: 0,
        fontSize: 15,
        lineHeight: "22px",
        fontWeight: 600,
        color: "var(--dsw-alias-label-primary)"
      },
      info: {
        display: "inline-flex",
        alignItems: "center",
        flexShrink: 0,
        color: "var(--dsw-alias-label-tertiary)",
        cursor: "help"
      },
      reset: {
        margin: "8px 0 0",
        fontSize: "13.5px",
        lineHeight: "20px",
        color: "var(--dsw-alias-label-secondary)"
      },
      right: {
        display: "flex",
        alignItems: "center",
        flex: "0 1 auto",
        gap: 14,
        minWidth: 0
      },
      amount: {
        fontSize: 15,
        lineHeight: "22px",
        color: "var(--dsw-alias-label-secondary)",
        fontVariantNumeric: "tabular-nums",
        whiteSpace: "nowrap"
      },
      barTrack: {
        width: 140,
        maxWidth: "100%",
        height: 6,
        flexShrink: 0,
        overflow: "hidden",
        borderRadius: 999,
        background: "var(--dsw-alias-border-l2)"
      },
      barFill: {
        height: "100%",
        borderRadius: 999,
        background: "var(--dsw-alias-brand-primary)",
        transition: "width 0.25s ease"
      },
      footer: {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: "8px 16px"
      },
      sync: {
        margin: 0,
        fontSize: "12.5px",
        lineHeight: "18px",
        color: "var(--dsw-alias-label-tertiary)"
      },
      button: {
        appearance: "none",
        border: "1px solid var(--dsw-alias-border-l2)",
        borderRadius: 8,
        background: "transparent",
        color: "var(--dsw-alias-label-primary)",
        padding: "5px 10px",
        font: "inherit",
        fontSize: "12.5px",
        lineHeight: "18px",
        cursor: "pointer"
      },
      buttonDisabled: {
        opacity: 0.55,
        cursor: "default"
      },
      loadingText: {
        margin: 0,
        fontSize: "13.5px",
        lineHeight: "20px",
        color: "var(--dsw-alias-label-secondary)"
      },
      errorText: {
        margin: 0,
        fontSize: "13.5px",
        lineHeight: "20px",
        color: "var(--dsw-alias-label-error, var(--dsw-alias-state-danger-label))"
      },
      inlineError: {
        margin: 0,
        padding: "0 2px",
        fontSize: "12.5px",
        lineHeight: "18px",
        color: "var(--dsw-alias-label-error, var(--dsw-alias-state-danger-label))"
      }
    };

    function InfoIcon() {
      return h("svg", {
        width: 16,
        height: 16,
        viewBox: "0 0 16 16",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 1.3,
        "aria-hidden": "true"
      },
        h("circle", { cx: 8, cy: 8, r: 6.25 }),
        h("path", { d: "M8 7.2v3.8", strokeLinecap: "round" }),
        h("circle", { cx: 8, cy: 4.9, r: 0.75, fill: "currentColor", stroke: "none" })
      );
    }

    function CreditsNavIcon({ size = 16 }) {
      return h("svg", {
        width: size,
        height: size,
        viewBox: "0 0 16 16",
        fill: "currentColor",
        "aria-hidden": "true"
      },
        h("rect", { x: 1.5, y: 8.5, width: 3, height: 6, rx: 1, opacity: 0.45 }),
        h("rect", { x: 6.5, y: 5.5, width: 3, height: 9, rx: 1, opacity: 0.75 }),
        h("rect", { x: 11.5, y: 2.5, width: 3, height: 12, rx: 1 })
      );
    }

    function LoadingCard() {
      return h("div", {
        style: { ...css.card, ...css.cardBlock },
        role: "status",
        "aria-busy": "true"
      }, h("p", { style: css.loadingText }, text("loading")));
    }

    function ErrorCard({ error, onRetry }) {
      return h("div", {
        style: { ...css.card, ...css.cardBlock },
        role: "alert"
      },
        h("p", { style: css.errorText }, localizedErrorMessage(error)),
        h("div", { style: { marginTop: 12 } },
          h("button", { type: "button", style: css.button, onClick: onRetry }, text("retry"))
        )
      );
    }

    function UsageCard({ usage, status, error, onRefresh }) {
      const locale = activeLocale();
      const refreshing = status === "loading";
      const unlimited = usage.unlimited === true && !(usage.total > 0);
      const percent = usage.total > 0
        ? clampPercent((usage.used / usage.total) * 100)
        : typeof usage.percentUsed === "number"
          ? clampPercent(usage.percentUsed)
          : 0;
      const amount = unlimited
        ? text("unlimited")
        : text("amount", {
            used: formatNumber(usage.used, locale),
            total: formatNumber(usage.total, locale)
          });
      const syncedAt = formatSyncTime(usage.fetchedAt, locale);
      const syncedLabel = syncedAt === null ? text("syncedNoTime") : text("synced", { time: syncedAt });

      return h(React.Fragment, null,
        h("div", { style: css.card },
          h("div", { style: css.left },
            h("div", { style: css.headingRow },
              h("h2", { style: css.cardTitle }, text("cardTitle")),
              h("span", {
                style: css.info,
                title: text("infoTooltip"),
                role: "img",
                "aria-label": text("infoLabel")
              }, h(InfoIcon))
            ),
            h("p", { style: css.reset }, formatResetText(usage.resetAt, locale))
          ),
          h("div", { style: css.right },
            h("span", { style: css.amount }, amount),
            unlimited ? null : h("div", {
              style: css.barTrack,
              role: "progressbar",
              "aria-label": text("progressLabel"),
              "aria-valuemin": 0,
              "aria-valuemax": 100,
              "aria-valuenow": Math.round(percent),
              "aria-valuetext": amount
            }, h("div", { style: { ...css.barFill, width: `${percent}%` } }))
          )
        ),
        error === null || error === undefined
          ? null
          : h("p", { style: css.inlineError, role: "alert" }, localizedErrorMessage(error)),
        h("div", { style: css.footer },
          h("p", { style: css.sync }, syncedLabel),
          h("button", {
            type: "button",
            style: refreshing ? { ...css.button, ...css.buttonDisabled } : css.button,
            disabled: refreshing,
            onClick: onRefresh
          }, refreshing ? text("refreshing") : text("refresh"))
        )
      );
    }

    function useUsageResource() {
      const state = useSyncExternalStore(subscribeUsage, getUsageSnapshot, getUsageSnapshot);

      useEffect(() => {
        void loadUsage();
      }, []);

      return { ...state, load: loadUsage };
    }

    function sidebarUsageText(usage, locale) {
      if (usage === null) return "—";
      if (usage.unlimited === true && !(usage.total > 0)) return text("unlimited");
      return text("amount", {
        used: formatNumber(usage.used, locale),
        total: formatNumber(usage.total, locale)
      });
    }

    function CopilotCreditsSidebarRow() {
      useLocaleRevision();
      const { status, usage, error } = useUsageResource();
      const locale = activeLocale();
      const amount = sidebarUsageText(usage, locale);
      let tooltip;
      if (usage !== null) {
        tooltip = `${amount} · ${formatResetText(usage.resetAt, locale)}`;
      } else if (status === "error") {
        tooltip = localizedErrorMessage(error);
      } else {
        tooltip = text("loading");
      }

      return h("div", {
        className: "ghcp-sidebar-stack",
        "data-copilot-credits-sidebar": ""
      },
        h("div", {
          className: "ghcp-sidebar-row",
          role: "status",
          title: tooltip,
          "aria-label": `${text("sectionLabel")}: ${tooltip}`
        },
          h("span", { className: "ghcp-sidebar-label" }, text("sidebarLabel")),
          h("span", { className: "ghcp-sidebar-value" }, amount)
        )
      );
    }

    const sidebarStyleSheet = `
.ghcp-sidebar-stack {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  align-items: stretch;
  box-sizing: border-box;
  order: -1;
  margin-top: 5px;
}
.ghcp-sidebar-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  width: 100%;
  height: 32px;
  padding: 0 11px;
  border-radius: 8px;
  box-sizing: border-box;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
  overflow: hidden;
}
.ghcp-sidebar-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ghcp-sidebar-value {
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
  overflow: hidden;
  text-overflow: ellipsis;
}
[data-sidebar-collapsed="true"] .ghcp-sidebar-stack {
  display: none;
}
@media (max-width: 1023px) {
  .ghcp-sidebar-row {
    min-height: 36px;
    height: auto;
  }
}
`;

    function CopilotCreditsSettings() {
      useLocaleRevision();
      const { status: stateStatus, usage: stateUsage, error: stateError, load } = useUsageResource();
      const state = { status: stateStatus, usage: stateUsage, error: stateError };

      const hasUsage = state.usage !== null;

      return h("div", { style: css.section },
        h("h1", { style: css.title }, text("title")),
        hasUsage
          ? h(UsageCard, {
              usage: state.usage,
              status: state.status,
              error: state.error,
              onRefresh: load
            })
          : state.status === "error"
            ? h(ErrorCard, { error: state.error, onRetry: load })
            : h(LoadingCard)
      );
    }

    function apply(ctx) {
      localeRuntime = ctx.locale;
      ctx.effect(
        () => ctx.locale.register(NS, { zh: ZH, en: EN }),
        "github-copilot-credits: locale dictionaries"
      );

      ctx.slots.inject("settings.section", () => ctx.slots.register({
        name: "settings.section",
        id: "github-copilot-credits",
        order: 12,
        locale: NS,
        label: () => text("sectionLabel")
      }, CopilotCreditsSettings));

      ctx.slots.inject("settings.section.icon", () => ctx.slots.register({
        name: "settings.section.icon",
        id: "github-copilot-credits"
      }, CreditsNavIcon));

      ctx.effect(() => {
        const style = document.createElement("style");
        style.dataset.githubCopilotCreditsSidebar = "";
        style.textContent = sidebarStyleSheet;
        document.head.appendChild(style);
        return () => style.remove();
      }, "github-copilot-credits: sidebar styles");

      ctx.effect(() => {
        const refreshWhenVisible = () => {
          if (document.visibilityState === "visible") {
            void refreshUsageIfStale();
          }
        };
        const timer = setInterval(refreshWhenVisible, AUTO_REFRESH_MS);
        document.addEventListener("visibilitychange", refreshWhenVisible);
        window.addEventListener("focus", refreshWhenVisible);
        window.addEventListener("online", refreshWhenVisible);
        return () => {
          clearInterval(timer);
          document.removeEventListener("visibilitychange", refreshWhenVisible);
          window.removeEventListener("focus", refreshWhenVisible);
          window.removeEventListener("online", refreshWhenVisible);
        };
      }, "github-copilot-credits: usage refresh");

      ctx.slots.inject("sidebar.footer.action", () => ctx.slots.register({
        name: "sidebar.footer.action",
        id: "github-copilot-credits",
        order: 10,
        locale: NS
      }, CopilotCreditsSidebarRow));
    }

    const module = { exports: {} };
    module.exports.inject = ["slots", "locale"];
    module.exports.apply = apply;
    return module.exports;
  }
});
