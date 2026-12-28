# 日屿 2.0 验证记录

2026 年 12 月 27 日，上海时间。正式地址为 [dayisle.netlify.app](https://dayisle.netlify.app/)。所有写入测试均使用专门创建的模拟任务和独立同步空间。

## 正式站

| 项目 | 实测结果 |
| --- | --- |
| 网页与权限 | 未登录浏览器可以打开页面、应用清单、离线脚本和推送公钥接口。不带凭据访问同步数据会收到 401。 |
| 跨设备 | WebKit 新建任务与备注，设置提前 43 分钟。Chromium 用同一同步码取回，标记完成，原设备显示完成。未连接时另一个浏览器看不到记录。 |
| 离线启动 | Chromium 断网重新加载正式网址，任务和完成状态仍在。 |
| 自动更新 | WebKit 保持编辑器打开跨越两次真实发布。原稿在切换期间保留，保存后自动载入新版本。已完成任务、新任务和同步空间均通过核对。 |
| 真实推送 | Firefox 通过 Mozilla 服务收到了两轮正式环境测试通知与定时提醒。第二轮在 19:25 关闭全部日屿标签页，任务 19:30 截止，提前 3 分钟。19:27:50 重开后通知列表中已有一条对应提醒，标题隐藏，任务定位正常。 |
| 安装 | 读取正式站 manifest、独立显示模式、图标、Apple 元数据和 Service Worker。单独的安装二维码、电脑安装卡片上的二维码都已解码核对。 |
| iPhone 锁屏 | 尚未在 iPhone 真机上验证。需要从主屏幕图标打开并允许通知。网络及系统设置可能影响送达时间。 |

## 中国大陆连通性抽测

使用 Globalping 的公开节点请求实际部署网址。最后一次发布后，在上海、北京、广州、成都、深圳、杭州各检查四项。[主页](https://api.globalping.io/v1/measurements/23LcJyGQMD9AhkzEO00021lIz)、[主脚本](https://api.globalping.io/v1/measurements/2xyfdhP8soZlOzHCo00021lIz)、[应用清单](https://api.globalping.io/v1/measurements/27z44QW5iIw23q6In00021lIz)均为 6/6 成功。[推送公钥接口](https://api.globalping.io/v1/measurements/2HdHlObrH3urNJWlE00021lIz)第一次成功 5/6，杭州节点出现连接重置。[再次抽测](https://api.globalping.io/v1/measurements/2qyFHw9fWmDtMlBPq00021lIz)有一次重置，[最后一轮](https://api.globalping.io/v1/measurements/2BmMfKuRSSAUlMKde00021lJ0)含杭州等地的 8 个节点均返回 200。测量记录由第三方限时保存。

这些是特定线路在测试时的 HTTPS 结果。不同时间、地区和校园网络可能有差异。检测服务只收到公开网址。同时验证了应用在断网时启动、写入和联网后合并。中国大陆节点未接触私人任务、同步码或推送订阅。

## 本地可复现测试

运行说明见[开发与部署](development.md#浏览器测试)。

- `npm run verify` 通过类型检查、ESLint、40 项自动化测试和生产构建。`npm audit` 当时报告 0 项依赖漏洞。
- [云端测试](../tests/cloud.test.ts)覆盖独立密钥、记录解密、并发版本写入、旧记录字段合并、提前量、任务取消、设备撤销、重复调度、失败重试、过期订阅、VAPID 签发与 Netlify Blobs 本地模拟器。
- [浏览器回归](../tests/browser.py)在 WebKit 和 Chromium 各验证 10 组流程，包含 110 项任务分页、上海跨年、离线冲突、导出、排程、计时和真实停服后的冷启动。
- [迁移测试](../tests/migration.py)分别从两种引擎导入 1.x 格式的领域、偏好、任务、专注、随记。接收端从另一种引擎核对全部旧字段、自定义提醒、任务定位和关闭提醒，导出物不含同步码与推送订阅。
- [版本切换](../tests/upgrade.py)模拟新资源下载失败、网络恢复、编辑期间更新、自动重载及静态缓存替换。
- [推送测试](../tests/webpush.py)使用隔离 Firefox 和单独的测试设备，测试后取消订阅。真实推送需要联网。
