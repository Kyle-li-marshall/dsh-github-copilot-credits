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

- 支持 DSH `^0.3.0-rc.2 || ^0.4.0-rc.2`。0.1.2 修正了升级到 DSH 0.4.0-rc.2 后阻止插件加载的旧兼容性声明，无需版本豁免。
- 需要已登录的 GitHub Copilot 提供方（`llm-pi-ai/github-copilot`），或设置 `GITHUB_COPILOT_OAUTH_TOKEN`。
- Host 插件只向浏览器返回归一化后的用量数据：已用额度、总额度、剩余额度、重置日期和套餐元数据；不会暴露凭据或账户身份。
- 侧边栏与设置页共用同一份用量状态：任一处刷新都会同时更新两处；窗口可见时每 60 秒静默核对，窗口重新可见、获得焦点或网络恢复时也会补查，点击 **刷新** 可立即核对。只有用量或重置信息真的发生变化时，才会更新界面和“Synced from GitHub at”时间；数据未变时不会重新渲染。刷新失败时保留上一次成功的数值。
- 插件没有配置项。
