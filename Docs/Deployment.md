# Windows + iPhone 部署

## 推荐路线

先在 GitHub Actions 跑无签名构建和模拟器。通过后才考虑 Apple Developer Program 和 Codemagic 签名。标准验证流程不要求分发证书，不会发布构建。

| 方案 | 需要什么 | 可以完成什么 |
| --- | --- | --- |
| GitHub Actions | GitHub 账户、可写私有仓库、允许工作流、剩余 macOS 预算 | README 现成流程。无需 Apple 开发者会员。GitHub Free 私库每月有 2,000 分钟基础额度，不能直接当 2,000 分钟 Mac 实际时长。以账户剩余额度、运行器计费和存储为准 |
| Codemagic | 账户、读取仓库授权。选择仓库根目录 codemagic.yaml 中的 ios-verify | 手动启动同一验证脚本。官方 2026 年 12 月公告将个人免费 Mac mini M2 额度调整为每月 250 分钟。请先看账号额度 |
| 借用 Mac + 个人 Apple 账户 | Xcode、USB 首次配对、信任此电脑和开发者模式 | 免费 Personal Team 可直接装机测试，描述文件通常 7 天到期，届时需要重新构建。不支持 TestFlight |
| Codemagic + TestFlight | Apple Developer Program、App Store Connect、签名材料和代码仓库授权 | 无需长期持有 Mac。Apple 年费通常为 US$99 或当地等值。TestFlight 每个构建最多 90 天，过期前更新 |
| Xcode Cloud | Apple Developer Program、可用 Xcode、授权项目和仓库 | 官方首次设置依赖 Xcode，纯 Windows 起步不优先 |

首次只使用一种 CI，限制付费超额使用，关闭自动触发。账号可能有额外身份验证要求。链接和额度会变动，开始前确认计费页。无签名产物不能通过改后缀或复制文件直接装到 iPhone。

## 借到 Mac 时的免费验证

1. 打开 Ledger.xcodeproj。Xcode 设置中登录 Apple 账户。在 Ledger target 的 Signing & Capabilities 勾选自动签名，Team 选择 Personal Team，把 com.example.ledger 改成自己的唯一标识。
2. 连接并信任 iPhone。按系统提示启用开发者模式及必要的开发者信任。选择手机作为目标，运行 Ledger。安装后从“快捷指令”查找两个动作。
3. 用测试动作验证连接，随后按 ApplePay.md 验证真实支付。换 Team、改 Bundle ID、重装前先导出备份。不要假定新签名版本会自动继承旧账本。

## 从 Windows 使用 Codemagic 签名及 TestFlight

以下单独启用。默认工作流不上传 Apple。配置分发前，需要账号所有者决定会员付费、授权范围、签名资产托管和实际上传。

1. 加入 Apple Developer Program，启用双重认证并处理 Apple 协议。注册唯一显式 App ID，如自己的反域名标识。将工程中应用的 com.example.ledger 和 Docs/testflight.yaml.example 中的 bundle_identifier 改成完全相同的值。可把测试 target 的 Bundle ID 一并换为自有前缀。无需为此配置商户收款证书。
2. 在 App Store Connect 的 Apps → ＋ 创建 iOS App 记录，选同一 Bundle ID，填写唯一可用显示名称、主语言和自己的 SKU。App 记录的名称需要可用，桌面名称可继续用 Ledger。
3. 在 App Store Connect 的 Users and Access → Integrations 中按权限创建专用 API key，记录 Issuer ID、Key ID，下载一次 .p8。在 Codemagic 的 Apple Developer Portal 集成中添加名为 LedgerASC 的连接。只赋予生成或读取相应签名资源与上传内部测试所需的权限。不要把 .p8、.p12、密码或验证码放进聊天、Git 或日志。
4. 在 Codemagic 的签名资产设置中生成或导入可用的 Apple Distribution 证书和私钥。为同一 Team、App ID 和证书生成或获取 App Store 类型 provisioning profile。确认平台中这两项可用，再用 ios_signing 选取。API key 负责访问 Apple 服务，不能替代分发证书的私钥。未获准时不要撤销现有证书。
5. 在单独分支把 Docs/testflight.yaml.example 复制为根目录 codemagic.yaml，复核集成名和 Bundle ID。先前 CI 必须通过。手动选择 internal-beta 构建。此工作流会把签名 IPA 上传至 App Store Connect，**只有确定允许上传后才运行**。模板会更新构建号。submit_to_testflight 设为 false 避免发起外部 Beta 审核，submit_to_app_store 设为 false，不提交公开商店审核。
6. 等待 Apple 处理完成，在 App Store Connect → TestFlight 中检查合规问题。创建内部测试组，加入具有合适访问权的自己的 Apple 账户和该构建。用 iPhone 的 TestFlight 接受邀请并安装。遇到提示时根据实际 App 依赖回答。本项目没有自建加密算法。
7. 下载构建结果和可用的测试日志，敏感材料仅保存在受控环境中。试用到期前导出 JSON 并上传新构建。更换 Bundle ID 会改变本地容器。

## 失败时定位

- 看不到 workflow，先查看默认分支是否有 .github/workflows/ios.yml、Actions 权限、Token 是否能写工作流。不要把仓库改成公开来排错。
- 没有 iOS 模拟器时，查看 results/devices.json 和 xcodebuild -showsdks，选配有兼容 runtime 的 macOS 镜像。未签名编译失败先查首个 Swift、资源或工程错误。
- 只有签名失败时再查 Team、证书私钥、profile 类型、过期时间、Bundle ID。没有使用 Apple 账户的无签名验证无法测试分发授权。

## 官方参考

- [GitHub Actions 计费](https://docs.github.com/en/billing/concepts/product-billing/github-actions) 和 [托管运行器](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)
- [Apple 会员](https://developer.apple.com/get-started/) 和 [个人账户限制](https://developer.apple.com/help/account/basics/about-your-developer-account/)
- [Xcode Cloud 要求](https://developer.apple.com/xcode-cloud/get-started/)
- [TestFlight 内测组](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/)
- [Codemagic 额度公告](https://codemagic.io/whats-new/)、[原生 iOS 构建](https://docs.codemagic.io/getting-started/building-a-native-ios-app/) 和 [签名](https://docs.codemagic.io/code-signing-yaml/signing-ios/)
