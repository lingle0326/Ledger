# 免费部署与安装

## 前提与成本

需要个人 GitHub 仓库管理权限，以及已验证邮箱的 Cloudflare 免费账户。不需要域名、Apple 开发者会员、Mac 或付费运行器。仅在同意将账本托管到 Cloudflare 后继续。如页面要求信用卡、升级或开启额外付费产品，停下核对，不要启用。

核对 [Workers 定价](https://developers.cloudflare.com/workers/platform/pricing/)、[D1 定价](https://developers.cloudflare.com/d1/platform/pricing/)、[D1 限制](https://developers.cloudflare.com/d1/platform/limits/) 和 [GitHub Actions 账单](https://docs.github.com/en/billing/concepts/product-billing/github-actions)。查阅时 Workers Free 动态请求每天 10 万、单次 CPU 10 ms，D1 每天读 500 万行、写 10 万行，免费账户共 5 GB，单库 500 MB。公开仓库用标准 ubuntu-24.04。免费配额和服务条款可能变化。限流、索引与备份恢复也产生读写，超限可能暂停请求。大文件先小批测试。

## 一次性配置

1. 在 Cloudflare 控制台选择 Workers & Pages，按提示开通免费的 workers.dev 子域名。不要绑定域名。进入 Storage & Databases → D1 SQL Database，创建名为 **ledger** 的专用空库，记录数据库 ID 和账户 ID。确认同一账户没有需要保留的 ledger-personal Worker。若重名，先修改 wrangler.json 的 name。
2. 在 Cloudflare 的 My Profile → API Tokens 创建仅限此账户的自定义令牌，授予 Workers Scripts Edit 和 D1 Edit。必要时加账户读取用于查询，不授予域名、账单或全局密钥权限。只在 GitHub 网页的 Settings → Environments → production 中将令牌写入环境 Secret **CLOUDFLARE_API_TOKEN**，并将两个 ID 分别写入 **CLOUDFLARE_ACCOUNT_ID**、**D1_DATABASE_ID**。限制 production 仅允许 pwa-migration。控制仓库写权限并审查工作流变更；部署权限可改变账本代码。
3. 确认已授权发布后，在 Settings → Secrets and variables → Actions → Variables 新建仓库变量 **LEDGER_DEPLOY**，值为 true。向 pwa-migration 推送一次提交（可用下方命令）。测试全绿才会执行远程迁移和发布。看 Actions → Ledger PWA → deploy 的输出取得实际 HTTPS 地址。若生产环境要求人工审批，需在 GitHub 上确认。首次上线尚无主人密钥，API 返回 503 是预期行为。
4. 在可信任的本地 PowerShell 运行下方密钥生成命令。将生成的 64 位随机值保存到个人密码管理器。到 Cloudflare → Workers & Pages → ledger-personal → Settings → Variables and Secrets 添加 **Secret** 类型的 OWNER_KEY，粘贴并部署。不要选普通明文变量。它只用于主人登录，不要放进快捷指令。此密钥留在 Worker Secret，CI 不需要它。后续部署保留同名 Secret，勿在 wrangler.json 重新定义。
5. 打开 HTTPS 根地址，使用 OWNER_KEY 登录。确认未登录浏览器访问 /api/v1/state 只能看到 401。先用模拟金额验证写入和重放，再导入数据、切换付款自动化。若要暂停自动发布，删除 LEDGER_DEPLOY 或设为 false。撤销 CI 令牌不影响已部署服务。

```powershell
git switch pwa-migration
git commit --allow-empty -m "Publish tested Ledger PWA"
git push origin pwa-migration
```

生成主人密钥，只在自己的设备运行，不向聊天、GitHub 或别人发送结果。

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))" | Set-Clipboard
```

## iPhone 安装和升级

在 Safari 打开上面的正式地址 → 分享 → 添加到主屏幕 → 若有「作为网页 App 打开」则启用 → 添加。从主屏幕启动，再登录一次并等到 Synced。主屏幕与 Safari 可能分开保存会话。不要使用无痕窗口。确认切到飞行模式后仍能重新打开，并在恢复网络后点同步。后续用同一网址，前台重新打开或 Settings → Check for updates → Install update。无需重签。

## 安全与恢复

- 路径 /api/v1/login 仅接受同源 JSON，使用高熵 OWNER_KEY 换取 30 天的 Secure、HttpOnly、SameSite=Strict 会话。写操作检查 Origin 和自定义头。快捷指令仅能 POST 到专用路径，数据库只保存令牌摘要。按 IP 每分钟分别限制登录 8 次、付款 30 次、其他 API 120 次。SQL 使用参数绑定，批处理校验版本，前端转义文本并设置 CSP。勿开启记录请求体或 Authorization 的日志。
- 这是单人部署。已同步的财务信息在 D1 和设备 IndexedDB 可读，不做端到端加密。仅在锁屏受保护的私人设备登录。隐私开关只遮挡页面，不代替设备锁。离线副本可在会话过期后保持可读，直到联网验证。共享设备先在线退出并确认缓存清除。
- 快捷指令泄漏时立即在 Settings → Apple Pay 撤销或替换令牌。主人密钥泄漏时在 Cloudflare 更新 OWNER_KEY，使旧会话失效，并单独轮换写入令牌。设备遗失后服务端无法远程抹掉离线副本。
- 每次替换数据前另存 JSON，定期验证可以读取。应用回退可将已验证旧代码作为新提交再发布；D1 迁移不会随代码自动回退，新增迁移需兼容旧版本。保留原生版及其备份，切回前先禁用网页自动化以免双记。
