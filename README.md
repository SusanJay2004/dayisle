<p align="center">
  <a href="https://dayisle.netlify.app/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/showcase/moonlight.svg">
      <img src="docs/showcase/daylight.svg" alt="日屿 Dayisle · 把一天的事，写在海风里。" width="100%">
    </picture>
  </a>
</p>

<p align="center">
  <strong>日屿 · 一本离线也能写的中文日程手帐</strong><br>
  手机上随手记，电脑上摊开看。
</p>

<p align="center">
  <a href="https://dayisle.netlify.app/"><img src="docs/showcase/launch.svg" width="85" alt="打开日屿"></a>
  <a href="#装到手机上"><img src="docs/showcase/install.svg" width="98" alt="安装到手机"></a>
  <a href="docs/guide.md"><img src="docs/showcase/guide.svg" width="85" alt="使用指南"></a>
</p>

![同一个周五，晴岛主题下安排一天，晚霞中专注挑选照片，星夜里回看本周完成的 25 项任务。界面使用示例数据。](docs/showcase/day.png)

<p align="center">
  <a href="docs/preview/light.png">晴岛</a>　·　<a href="docs/preview/sunset.png">晚霞</a>　·　<a href="docs/preview/night.png">星夜</a>　·　<a href="docs/guide.md#外观与时间">极光海岸</a>　 / 　<a href="docs/preview/desktop.png">查看桌面版</a>
</p>

## 周四动笔，周五交稿

点「新建任务」，试着在任务名称里写下这一行。日屿会在本机识别时间和时长，保存前可以逐项调整。

```text
下周四15:00 写初稿 45分钟 截止下周五16:00
```

![周四 15:00 计划动笔，周五 00:00 未完成则顺延，周五 16:00 仍是截止时间。](docs/showcase/tide.svg)

周四临时开了个会，初稿没写完。上海时间零点一过，任务就出现在周五的清单里，标着「顺延 1 天」。**交稿时间仍是周五下午四点。** 如果开启了后台通知，默认提前半小时提醒。

### 把一份报告排进这周

1. 从交稿日[倒排计划](docs/preview/backplan.png)，把提纲、初稿、校对分到几天里。可以跳过周末，也可以提前一天收尾。
2. 用[智能排程](docs/preview/schedule.png)找出今天的空档。已经定好的会议留在原位，任务之间可以留几分钟喘口气。
3. 动笔时开一轮[专注计时](docs/preview/focus.png)。周末在[回顾](docs/preview/review.png)里按领域导出 Markdown 周报，随记默认留给自己。

<details>
<summary><strong>展开桌面版预览与快捷键</strong></summary>

![桌面版日屿，左侧切换领域，中间操作周历和清单，右侧查看进度、截止事项与随记](docs/preview/desktop.png)

按 <kbd>N</kbd> 新建任务，<kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>K</kbd> 搜索，<kbd>←</kbd> <kbd>→</kbd> 切换日期，<kbd>T</kbd> 回到今天。

</details>

## 装到手机上

<a href="https://dayisle.netlify.app/"><img align="right" src="docs/showcase/scan.svg" alt="扫码打开日屿，仅含应用网址" width="123"></a>

**iPhone**　用 Safari 打开 [dayisle.netlify.app](https://dayisle.netlify.app/)，轻点「共享」→「添加到主屏幕」。如果看到「作为网页 App 打开」，保持开启。无需注册。

**首次启动**　从主屏幕联网打开，等到设置里显示「离线可用」。此后每次打开或切回前台，日屿都会检查更新。编辑期间，日屿会等到你关闭编辑器再切换版本。

**后台提醒**　iOS 16.4 及以上，从主屏幕打开日屿。点海鸥头像，在「同步与备份」开启云同步，再到「截止提醒」允许通知并发送测试。每项任务可以单独设置提前量，最早可提前 30 天。[查看安装与提醒指南 →](docs/guide.md)

## 隐私与注意事项

> [!IMPORTANT]
> 网址和安装二维码可以公开分享。**同步码相当于钥匙，持有者可以读写整个同步空间。** 请把它存进密码管理器，换设备时选「已有同步码」。请勿在 Issue 或截图中贴出同步码和备份内容。

- **本机与备份**　默认保存在当前设备。浏览器和主屏幕 App 可能使用不同的存储空间。卸载或清理前先导出 JSON，备份含明文，需妥善保存。
- **云端同步**　任务正文、随记和偏好在设备上加密后上传。为安排提醒，服务端仍会保存记录编号、提醒时间、设备订阅等信息。[了解数据如何保存](docs/development.md#数据与提醒)
- **通知送达**　离线修改要等同步成功才会影响提醒。网络、系统专注模式和托管额度都可能影响送达，重要日期可另存到系统日历。

## 在本地运行

日屿是一款基于 React 和 TypeScript 的渐进式网页应用（PWA）。使用 Node.js 22.13 或更高版本，在终端执行以下命令。

```sh
git clone https://github.com/SusanJay2004/dayisle.git
cd dayisle
npm ci
npm run verify
npm start
```

打开 [127.0.0.1:8787](http://127.0.0.1:8787/)。本地服务自带 SQLite 数据库和提醒队列，无需连接线上站点。

<p align="center">
  <a href="docs/development.md">开发部署</a> · <a href="docs/verification.md">测试</a> · <a href="docs/illustrations.md">岛屿画册</a> · <a href="https://github.com/SusanJay2004/dayisle/issues">反馈</a>
</p>
