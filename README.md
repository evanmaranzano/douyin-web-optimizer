# 抖音网页版优化

保留抖音原始配色，针对网页版做体验优化的 Tampermonkey 脚本：自动福袋/红包、直播间默认隐藏送礼物栏、关注页直播排序、自动清晰度、网页全屏与镜像快捷键等。

## 功能

- 进入直播间默认隐藏底部送礼物 / 支付栏（快捷键 `=` 或 `*` 切换）
- 自动参与福袋 / 红包（识别倒计时、登录态、是否需消费，仅在免费时自动领取）
- 关注页直播列表按关注优先级、福袋、红包重排，并清理「作品未看」「精选关注人」等噪声
- 自动选择最高可用清晰度
- 礼物 / 系统提示弹幕过滤
- 网页全屏快捷键 `-`、视频镜像快捷键 `/`、自动福袋开关 `Numpad9`
- 保留抖音原始主题色，不强制覆盖
- 使用 history 路由监听代替 URL 轮询，无 jQuery / howler 依赖

## 安装

1. 安装 [Tampermonkey](https://www.tampermonkey.net/) 浏览器扩展
2. 点击 [安装脚本](https://raw.githubusercontent.com/evanmaranzano/douyin-web-optimizer/main/douyin-web-optimizer.user.js)，Tampermonkey 会引导完成安装
3. 打开 [douyin.com](https://www.douyin.com/) 或任意直播间，脚本自动运行；后续更新由 Tampermonkey 通过 `@updateURL` 自动拉取

## 快捷键

| 按键 | 功能 |
| --- | --- |
| `-` | 网页全屏 |
| `=` / `*` | 显示 / 隐藏直播间底部送礼物栏 |
| `/` | 当前视频镜像翻转 |
| `Numpad9` | 开关自动福袋 / 红包 |

## 配置

配置保存在 Tampermonkey 存储（key：`douyin_web_optimizer_howie_config_001`），包含 `autoLucky`、`hidePayment`、`giftFilter`、`autoQuality`、`liveSort`、`log` 等开关。关注页直播优先级列表存储在 key `zz`（主）与 `zzb`（次）。

## 许可证

[MIT](./LICENSE) © 2026 Howie (Zeng Haoyu)
