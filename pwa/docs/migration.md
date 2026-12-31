# 迁移对照与账单核对

| 原 iOS 功能 | PWA 位置及差异 |
| --- | --- |
| SwiftUI 四个标签、暖白和鼠尾草绿、深色、原图标 | Home、Transactions、Insights、Settings，沿用 Ledger.png 缩放出的 180/192/512 图标，使用 SVG 线条图标与系统字体 |
| SwiftData 保存的 Book、Entry、Preferences | D1 保存主账本，IndexedDB 保存离线副本和待提交修改，跨设备按记录版本检查冲突 |
| App Intent 接收交易 | iPhone Transaction 自动化发 HTTPS 请求，独立写入令牌，可撤销。没有原生后台权限 |
| 手动记账、编辑、删除、收入、退款及重复核对 | 右上角 + 和交易详情，保留来源，待核对默认不计入支出 |
| 搜索、月历、分类、支付方式 | Transactions 可跨月查商户、日期、金额、类型、分类、来源及重复状态。支付方式在列表和编辑器显示 |
| 原有 12 类、商户别名、学习、隐藏、排序 | Categories、Merchant rules、编辑页 Remember category。新账本增加 Health。原生备份完整恢复按原分类，需自行增补 Health |
| 总预算、日常、固定、分类限额 | Monthly budget，按生效月延续。Insights 展示执行情况 |
| 本月、日均、预测、上月同期、常去商户、分类、趋势 | Home / Insights，另加今天、年度与可展开数值。分组按墨尔本时区 |
| 账户隐私及导出 | 主人密钥、设备缓存、遮挡及金额隐藏。CSV/JSON **明文**导出，编辑器也显示金额 |
| 导入回执和连接测试 | 最多显示 20 条近期已认证请求事件，快捷指令用独立 TEST 请求验证。旧原生诊断记录、SF Symbol 名称不导入。不会导入或导出任何会话和令牌 |

## 迁移真实账本

1. 先在原生 Ledger 的 Settings → Export, backup & restore → Save complete backup 保存 JSON，并另存 CSV。保留原始文件，确认原版能恢复前不要卸载。若签名失效且没有备份，网页无法读取其沙盒，需先用原签名团队和相同 Bundle ID 恢复原版访问，或按现有对账记录手动补录。
2. 暂停旧自动化，记录账单笔数、支出减退款的净额、当月净支出。打开网页 Settings → Import & backup，先导出网页现有 JSON，再选原生备份。推荐迁入空账本。原生 JSON 的日期从 2001-01-01 UTC 起算秒数，网页保存 Unix 毫秒。原生 CSV 为带时区的 ISO 8601，精度到秒。
3. 核对 File、New、Already saved、Skipped conflicts 和 After import。默认 Merge 按交易 ID 去重，已有同 ID 不同内容的记录保留线上版本。仅未配置的空账本同时采用原来的偏好、预算与规则。若网页已经修改过设置且要完全采用旧账本，先备份，再选 Switch to full restore 并确认。这会在线原子替换账本，预览后若服务器有变动则中止。
4. 等待 Verified，并重新加载复核记录数、金额、跨月交易、重复状态、自动来源和预算。若有冲突请对比两份 JSON，按需要编辑。只在确认相同金额与商家确属重复后才删除。来自不同文件的不同 ID 不会被静默合并。CSV 不含完整设置，适合明细核对和增量合并，表头必须与原生导出一致。
5. 停用旧写入动作后再启用新版快捷指令。当前环境没有访问你的 iPhone 私人账单，迁移测试使用与 Swift 导出格式一致的合成样本。
