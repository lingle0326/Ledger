# Ledger · iPhone

面向澳洲日常消费的离线 AUD 账本。使用 SwiftUI、SwiftData、App Intents 和 Swift Charts。最低 iOS 17，iPhone 竖屏，默认英文界面，墨尔本记账日。没有注册、服务器、第三方 SDK 或 API 密钥。

Codemagic 已完成 iPhone 无签名 Release 构建和两台模拟器的测试。真机安装、快捷指令映射和真实 Apple Pay 触发仍待验证。详见 [测试记录](Docs/Verification.md)。

## Windows 云端验证

已验证的方式是将仓库添加到 Codemagic，使用 main 分支中的 ios-verify。选择个人账户的免费 Mac mini M2 分钟，手动启动 Ledger simulator and unsigned device build。完成后可在 Artifacts 下载测试日志和浅色、深色界面截图。此任务不上传应用也不产生可直接安装的 IPA。

### 备用 GitHub Actions 流程

1. 如果你是项目维护者，可直接跳到第 3 步。要在自己的账户下独立验证，可在 [GitHub](https://github.com/new) 创建一个空的 **Private** 仓库。不要勾选 README、许可证或 gitignore。确认 Actions 有剩余额度，限制付费超额使用。项目只需要标准 macOS 托管运行器。
2. 解压本包，进入含有 Ledger.xcodeproj 的目录。在 Windows 资源管理器地址栏输入 powershell。安装了 [Git for Windows](https://git-scm.com/download/win) 后可以用以下命令。将 OWNER/REPO 换成自己的仓库路径。初次推送按 Git 的浏览器授权提示操作。若本目录已经是仓库，先确认远端和暂存区，只推送项目文件。
   
```powershell
git init -b main
git add .github .gitattributes .gitignore Ledger Ledger.xcodeproj Docs Tests Scripts README.md Package.swift codemagic.yaml
git commit -m "Ledger iPhone first build"
git remote add origin https://github.com/OWNER/REPO.git
git push -u origin main
```

3. 在 GitHub 仓库打开 **Actions → Ledger iOS → Run workflow → main**。首次可关闭 extended 减少用量。仅当主分支提交消息含有 [verify-ios] 时，才会在推送后自动构建。请确认工作流文件已随源码上传，尤其是隐藏目录 .github。
4. 查看编译日志。在运行摘要下载 ledger-results，内有构建日志、可生成的测试结果和界面截图。先修正首个真实错误，再跑 extended。运行器选择最新已安装 iOS 中相对较小和较大的 iPhone，设备不足时两次可能是同一型号。扩展模式使用深色和更大字号。
5. 通过模拟器验收后，按 [签名与真机安装](Docs/Deployment.md) 选择 TestFlight 或借用 Mac。未经签名的构建不能安装在自己的 iPhone。验证时不需要在仓库保存 Apple 账号信息或银行数据。

## 在 Mac 上构建

- 安装具有 iOS 17+ SDK 和 iPhone Simulator 的稳定版 Xcode。建议 Xcode 26 系列或兼容更新版本。运行一次 Xcode，完成首次安装、许可和模拟器组件下载。
- 双击 **Ledger.xcodeproj**，选择共享 Scheme **Ledger**、任一支持的 iPhone 模拟器，按 ⌘R。⌘U 运行宿主测试和 UI 测试。Package.swift 仅用于纯 Swift 核心测试，打开此文件不会启动 iOS 界面。
- 在项目根目录可运行以下命令。完整脚本会启动并关闭选中的模拟器，并改动其外观、字号，建议在 CI 或专用测试设备执行。

```sh
swift test
bash Scripts/verify-ios.sh
```

## 第一次使用

- 手动记录可直接点首页右上角加号。收款、退款和没有触发自动化的支出均在此添加。记录日期使用 Melbourne 时间。收入独立保存，不抵减消费。
- 到 Settings → Monthly budget 填预算。按需设置总额、固定、日常和分类限额。没有限额时不显示虚假的剩余额度。上月计划自动沿用，保存空值可从该月关闭。
- 按 [快捷指令设置与真机清单](Docs/ApplePay.md) 配置个人自动化。Ledger 没有读取 Wallet 历史的接口。记账来源 Shortcut 只说明动作被调用，无法验证输入一定来自 Apple Pay。
- 未识别的消费会进入 Uncategorised。编辑后打开 Remember this merchant，未来同前缀商户会采用修正类别。用户规则优先，其次按完整词前缀最长匹配。隐藏类别保留历史记录。
- Transactions 中按 Duplicates 查看疑似重复。确认独立消费选 Keep both，重复项选 Discard duplicate。手动添加默认 Card，需要时改为 Apple Pay。
- Settings → Export, backup & restore 中，CSV 用于查看，JSON 用于完整恢复。可读文件请保存到受保护的个人位置。建议选 On My iPhone。恢复会替换旧账本，请先另存当前备份。
- 金额隐藏仅用于日常浏览，编辑页和导出仍含明文。Cover app switcher 尝试在切入后台时遮住界面。系统备份、用户选择的文件服务和快捷指令自身的隐私设置由 iOS 与用户控制。

## 计算口径

- 货币按 Int64 澳分存储，输入最多两位小数。每笔 A$0.01 到 A$999,999,999.99。负号、小数逗号、不明确的异常格式拒绝自动入账。货币码留空按 AUD 处理。澳元以外的卡片请勿配置。
- 月支出为当月有效支出减当月到账退款。待核对重复项和收入不计入。按固定标记拆分。跨月退款记在到账月，原交易仍保留。分类占比以各类正净额之和为分母，净退款仍显示数额。
- 日均日常消费按本月日常净额除以已过自然日数，含今天和零消费日。预测为已发生净额加上正的日常日均额乘剩余天数，最后按分四舍五入。固定支出只计已发生部分，不推算尚未扣款的房租，月初可能偏低。没有消费时不预测。未做未来周期性扣款生成。
- 当前月对比上月相同日期范围，上月天数不足取月底。历史完整月份按整月比较。周趋势从周一开始，月初月末截断。既有预算使用率最低显示 0%，超额可超过 100%，通过页面提醒，不发推送。
- 示例为纯计算说明，固定支出 $1,000，日常净额 $100，30 天月份的第 10 天，日均 $10，预计 $1,300。App 首次启动没有示例账单。

## 工程目录

| 位置 | 用途 |
| --- | --- |
| Ledger/Core | 金额、时间、分类、导入、统计、校验、备份和 CSV |
| Ledger/App | App 生命周期、SwiftData 存储和两个 App Intent |
| Ledger/Views | 四个主页面和编辑、配置、导入导出界面 |
| Tests/CoreTests | Swift Package 的核心逻辑测试 |
| Tests/Device | App 宿主下的 SwiftData 重开与 Intent 测试 |
| Tests/UI | 独立内存账本，录入和四页截图 |
| Scripts | Windows 检查和 macOS 构建入口 |
| Docs | 自动化、部署、验证状态与下一版建议 |

在 Windows 上可用 Python 3.10+ 执行 `py -3 Scripts/check.py`。没有时区库会跳过夏令时对照检查。它不能代替 Swift 编译和 Apple 设备验证。
