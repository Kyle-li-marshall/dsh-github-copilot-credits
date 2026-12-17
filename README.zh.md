# GitHub Copilot AI credits

在 DeepSeek Harness 中显示 GitHub Copilot 当前计费周期的 AI credits 用量，与 GitHub Copilot 用量页面保持一致。

## 在哪里查看

打开 **设置 → Copilot AI credits**。页面显示与 GitHub 一致的数值：

- 当前周期已使用 / 总额度（AI credits）
- 周期用量进度条
- 重置日期和剩余天数

数据通过 DSH 中 GitHub Copilot 提供方已保存的 OAuth 凭据，从 GitHub 的 Copilot 用户接口实时读取。OAuth 凭据不会发送到浏览器，也不会写入本插件。

点击 **刷新** 可重新从 GitHub 读取最新数值。如果尚未登录 GitHub Copilot，页面会提示前往 **设置 → GitHub Copilot** 登录。

## 说明

- 需要已登录的 GitHub Copilot 提供方（`llm-pi-ai/github-copilot`），或设置 `GITHUB_COPILOT_OAUTH_TOKEN`。
- Host 插件只向浏览器返回归一化后的用量数据：已用额度、总额度、剩余额度、重置日期和套餐元数据；不会暴露凭据或账户身份。
- 插件没有配置项；只有打开页面或点击刷新时才会请求 GitHub。
