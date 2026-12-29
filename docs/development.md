# 开发与部署

[返回首页](../README.md) · [使用指南](guide.md) · [测试记录](verification.md)

日屿采用 React、TypeScript 和 Vite。浏览器端先写本机数据库，再按需同步。开发环境使用 SQLite，线上适配器使用 Netlify Blobs。两者共用一套同步协议和提醒逻辑。

## 本地调试

需要 Node.js 22.13 或更高版本。在仓库根目录运行以下命令。

```sh
npm ci
npm run verify
npm start -- --port 8787
```

`verify` 依次执行类型检查、ESLint、单元测试和生产构建。启动后访问 [127.0.0.1:8787](http://127.0.0.1:8787/)，服务会从 `dist/client` 提供构建结果。数据库放在本机 `.dayisle/` 目录。默认只监听本机回环地址。

如果需要前端热更新，保持上面的服务运行，在另一终端执行 `npm run dev`，打开 Vite 输出的地址。开发服务器将 `/api` 代理到 8787 端口。安装、离线、升级和通知相关的改动请使用生产构建验证。

## 数据与提醒

| 位置 | 分工 |
| --- | --- |
| [本机存储](../lib/store.ts) · [记录合并](../lib/records.ts) | IndexedDB 保存任务与待上传的改动。多设备并行修改时按字段合并，相关的时间字段一起处理。 |
| [同步码与加密](../lib/vault.ts) | 用 Web Crypto 生成同步码，通过 HKDF 分离认证凭据和内容密钥，在设备上用 AES-GCM 加密记录。 |
| [同步接口](../server/api.ts) · [存储层](../server/storage.ts) | 根据认证凭据的摘要区分同步空间。记录版本、任务变更和提醒状态通过条件写入保持一致。 |
| [本地服务](../server/local.ts) · [定时函数](../netlify/functions/reminders.mts) | 本地进程每 15 秒检查一次提醒。Netlify 正式环境每分钟检查一次。关闭本地服务后，本地提醒也会停止。 |
| [Web Push](../server/push.ts) · [Service Worker](../scripts/sw.js) | 服务端向订阅设备发送提醒，客户端处理通知、点击定位、离线加载和版本切换。 |

任务正文、随记和偏好由客户端加密。服务端仍可见记录标识、版本、提醒时间、提前量、相关归档状态、设备订阅端点与公钥等元数据。设备上的本机副本和导出的 JSON 备份含明文。任何持有同步码的人都能访问相应空间。

请用模拟任务进行开发和截图。不要提交同步码、私人备份、真实订阅、访问令牌和本地数据库。

## 发布更新

[日屿正式站](https://dayisle.netlify.app/)跟踪 [GitHub 仓库](https://github.com/SusanJay2004/dayisle)的 `main` 分支。推送到 `main` 或将拉取请求合并到 `main` 后，GitHub 会通知 Netlify。正式构建运行 `npm run verify`，通过后发布网页与函数。失败时保留上一次成功发布的版本。只在本机提交或把代码推到其他分支不会更新正式站。

1. 在 Netlify 项目的 **Deploys** 确认生产发布对应这次提交，状态为 **Published**。排查未触发的发布时，先核对仓库地址与生产分支，再检查 GitHub Webhooks 中最近一次 `push` 的投递状态。仓库改名、重建或迁移后，需要重新核对只读部署密钥和 Webhook。
2. 在已安装的日屿里，联网打开或切回前台。进入个人设置，底部的八位版本号对应构建日志中 `Offline shell prepared` 后的前八位。它由前端内容生成，与 Git 提交号不同。只改文档或服务端时，客户端版本号可以保持不变。
3. 继续使用原站点、域名和应用标识。更新只替换静态资源，已保存的记录、同步凭据和本机偏好沿用原存储。改动数据结构时先验证旧数据迁移；切勿用清除网站数据的方式更新应用。

## 部署自己的实例

1. 在自己的 Netlify 账号中创建项目。可从仓库导入，也可将本地副本与自己的项目关联。[配置文件](../netlify.toml)已指定构建命令、静态资源目录和函数目录。
2. 使用 Netlify CLI 发布时，先运行 `netlify status` 核对目标项目。确认指向自己的实例后再执行 `netlify deploy --prod`。仅上传静态文件会缺少同步接口和后台提醒。
3. 在正式 HTTPS 地址确认应用可以打开，`/api/info` 返回推送配置。在两台测试设备间同步一项示例任务，启用通知，再关闭页面验证定时提醒。

[生产存储适配器](../server/netlify.ts)使用站点级 Blobs。VAPID 密钥首次使用时生成并持久化。新建项目不会沿用另一站点的数据库和签名密钥。更换域名前，请从原应用导出备份，并在新地址重新安装和授权通知。

持续部署前请核对谁能修改构建代码、读取站点数据和发布函数。公开源码不会授予访客这些权限。托管平台的[用量限制](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/credit-based-pricing-plans/)可能影响同步与提醒。

## 浏览器测试

保持 8787 端口的服务运行。在独立的 Python 环境中执行以下命令。

```sh
python -m pip install playwright==1.59.0
python -m playwright install webkit chromium firefox
python tests/browser.py webkit
python tests/browser.py chromium
python tests/area_appearance.py
python tests/migration.py
python tests/upgrade.py
```

单独运行 `python tests/webpush.py` 可以验证关闭日屿页面后的通知。测试通过 Mozilla 推送服务发送真实通知，使用隔离的 Firefox 订阅和模拟任务，结束后取消测试订阅。手机锁屏送达需要在目标设备上另行验证。
