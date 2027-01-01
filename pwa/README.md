# Ledger · iPhone 网页版

**切换语言**　登录页或 Settings → Language 可直接选择「简体中文」或 English。默认英文，偏好保存在当前设备的浏览器或主屏幕 App 中，离线也可切换。内置分类按语言显示，商户名、自定义分类、澳元金额、墨尔本时区、接口和备份格式保持不变。

一个人、一套澳元账本、一个独立站点。原生 iOS 工程仍在仓库根目录。网页版不使用 App Intents、开发者模式、证书或 Apple Developer 会员。付款触发依靠 iPhone 的「快捷指令」，写入的是个人部署的 Cloudflare D1。使用前需接受账单将由 Cloudflare 托管这一变化。

- [部署与 iPhone 安装](docs/deploy.md)
- [Apple Pay 快捷指令与断网补录](docs/shortcut.md)
- [原生功能对照与迁移](docs/migration.md)
- [测试结果、已知限制和真机验收](docs/verification.md)

下图为 Windows Chrome 运行合成账单时的页面截图，包含修改交易前后的金额。

![首页、趋势和深色模式](docs/preview.png)

## Windows 本地运行

安装 Node.js 24，打开 PowerShell。以下为本机开发环境，手机不能通过这个地址访问，不要把开发服务转发到公网。

```powershell
git clone --branch pwa-migration https://github.com/lingle0326/Ledger.git
Set-Location Ledger/pwa
$env:OWNER_KEY = node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
$env:OWNER_KEY | Set-Clipboard
node scripts/dev.js
```

在 Chrome 打开 http://127.0.0.1:4173 ，粘贴刚复制的临时访问密钥。数据库位于被忽略的 .local/dev.sqlite，本地测试和云端使用不同的密钥、数据库和令牌。关闭终端后本地密钥需要重新设置。公网只用 HTTPS。

## 技术选择

- 前端使用浏览器原生 ES 模块、CSS、SVG 和原生表单，免打包且没有生产 npm 依赖。直接在浏览器和 Worker 复用 public/core.js 做金额、日期、分类和校验，减少重复实现。目标为现代 iOS Safari，建议 iOS 17 或更高。
- server/worker.js 只负责 /api/v1/，静态资源由同一 Worker 的 Assets 提供。migrations/0001_base.sql 创建账本、提交记录、会话、快捷指令令牌摘要、限流和事件表。只供一位用户，部署给第二个人必须分开 D1 和 Worker。
- public/sync.js 用 IndexedDB 保存最近账本和未上传修改，Web Locks 串行处理多个窗口。先存本地，再按顺序提交。打开、切回前台、联网以及前台每分钟尝试同步。HTTP 401 要求重新登录，409 冲突保留本地编辑，先导出 JSON，再在 Sync & storage 放弃本机未提交更改、重载并手动合并。不要在仍有 pending 时删除主屏幕 App 或清空网页数据。
- public/sw.js 只缓存列出的静态文件，不缓存 API 或密钥。CI 为每次部署写入独立版本。新版本完成缓存后点 Install update，等待输入结束和同步完成。手动发布必须一起变更 sw.js 与 version.json 的版本。
- 账本只用整数分。支出减退款是净支出，收入和待核对重复记录不计入。按 Australia/Melbourne 日历归属；退款在退款日冲减。统计忽略未来时间。日均为日常净支出除以已过日数（含今天），预测为已入账净支出加剩余天数乘非负日常均值，固定支出只计一次。上月同期按相同日号截断，已结束的月份比较完整上月。周以周一开始，月初月末为部分周。预算从指定月份延续，空白项取消对应限额。超支在页面显示，不发推送。

## 测试

```powershell
node --test test/api.test.js
npm install --no-save --package-lock=false playwright@1.56.1
npx playwright install chromium
node test/browser.cjs
```

Windows 默认使用用户目录下安装的 Chrome。也可设置 LEDGER_CHROME 指向本地 Chromium 可执行文件。GitHub Actions 使用 Linux Chromium、WebKit 和本地 workerd/D1。测试全部使用一次性密钥和合成账单。不要用生产令牌或真实备份跑 CI。
