"""PWA integration checks against a disposable local SQLite database and production build.

Run with 'npm start -- --port 8787' active. All fixture accounts are random
and requests use a loopback-only origin. No production accounts are required.
"""

from __future__ import annotations

import datetime as dt
import http.client
import http.server
import json
import socket
import secrets
import sys
import threading
import uuid

from playwright.sync_api import expect, sync_playwright

ORIGIN = "http://127.0.0.1:8787/"
expect.set_options(timeout=12_000)


codes = {}


def identity():
    return "fixture_" + uuid.uuid4().hex


def device(browser, user, *, width=393, height=852, zone="Asia/Shanghai"):
    context = browser.new_context(
        viewport={"width": width, "height": height},
        locale="zh-CN",
        timezone_id=zone,
        is_mobile=width < 850,
        has_touch=width < 850,
        color_scheme="light",
        reduced_motion="reduce",
    )
    context.identity = user
    return context


def visit(context, url=ORIGIN, now=None):
    page = context.new_page()
    page.set_default_timeout(14_000)
    if now:
        page.clock.set_fixed_time(now)
    page.goto(url, wait_until="networkidle")
    expect(page.locator(".frame")).to_be_visible()
    if not context.identity:
        return page
    if page.locator(".sync-status").text_content() == "仅存本机":
        tap(page, "个人设置")
        page.locator("dialog .menu-row",has_text="同步与备份").first.click()
        user = context.identity
        if user in codes:
            tap(page, "已有同步码")
            page.get_by_label("输入同步码", exact=True).fill(codes[user])
            tap(page, "连接并同步")
        else:
            tap(page, "开启云同步")
            codes[user] = page.locator("code[aria-label='我的私人同步码']").text_content()
        synced(page)
        close(page)
        close(page)
    synced(page)
    return page


def synced(page):
    expect(page.locator(".sync-status")).to_have_text("云端已同步")


def button(page, label):
    return page.get_by_role("button", name=label, exact=True)


def tap(page, label):
    button(page, label).click()


def done(page, title, checked=False):
    return page.get_by_role("checkbox", name=("取消完成 " if checked else "完成 ") + title, exact=True)


def close(page):
    page.locator("dialog[open]").last.locator('[aria-label="关闭"]').click()


def create(page, title, area="实习工作"):
    tap(page, "在" + area + "添加任务")
    field = page.get_by_label("任务名称", exact=True)
    field.fill(title)
    page.locator(".save-task").click()
    expect(field).to_have_count(0)


def sync(page):
    # Use the application's actual visibility/focus resumption path.
    with page.expect_response(lambda r: r.url.endswith("/api/sync") and r.request.method == "POST") as res:
        page.evaluate("window.dispatchEvent(new Event('online'))")
    assert res.value.status == 200, res.value.status
    synced(page)


def check_auth(browser):
    data = {"version": 2, "owner": None, "cursor": 0, "writes": []}
    with device(browser, None) as context:
        def probe(expected, payload=data, headers=None, path="sync"):
            result = context.request.post(ORIGIN + "api/" + path, data=payload, headers=headers or {})
            assert result.status == expected, (result.status, result.text()[:140])
            return result.json()
        probe(401,headers={"X-Dayisle":"2"})
        probe(403)
        auth = {"X-Dayisle":"2", "Authorization":"Bearer " + secrets.token_urlsafe(32)}
        probe(401,headers=auth)
        probe(200,{},auth,"create")
        probe(409,{**data, "owner": "a"*64},auth)
        probe(400,{**data,"cursor": -1},auth)
        assert probe(200,headers=auth)["rows"] == []
    print("PASS  authenticated, scoped, same-origin protocol")


def check_conflicts(browser):
    user = identity()
    with device(browser, user) as first, device(browser, user, width=1300, height=920) as second:
        phone = visit(first)
        create(phone, "保留跨设备改动")
        synced(phone)
        pc = visit(second)
        label = "保留跨设备改动"
        expect(done(pc, label)).to_be_visible()
        first.set_offline(True)
        done(phone, label).click()
        expect(done(phone, label, True)).to_be_checked()
        pc.locator(".task-title", has_text=label).click()
        pc.get_by_label("任务备注").fill("来自电脑的补充备注")
        pc.locator(".save-task").click()
        expect(pc.locator("dialog")).to_have_count(0)
        synced(pc)
        first.set_offline(False)
        synced(phone)
        sync(pc)
        for p in (phone, pc):
            expect(done(p, label, True)).to_be_checked()
            p.locator(".task-title", has_text=label).click()
            expect(p.get_by_label("任务备注")).to_have_value("来自电脑的补充备注")
            close(p)
        phone.reload(wait_until="networkidle")
        expect(done(phone, label, True)).to_be_checked()
        with device(browser, identity()) as isolated:
            expect(visit(isolated).locator(".task-row")).to_have_count(0)
    print("PASS  simultaneous offline phone completion and desktop note, isolation")


def midnight(browser):
    # Deliberately run outside China. No wall clock or machine settings are changed.
    start = dt.datetime(2026, 12, 31, 15, 59, 57, tzinfo=dt.timezone.utc)
    with device(browser, identity(), zone="America/Los_Angeles") as c:
        p = visit(c, now=start)
        expect(p.locator(".hero-date")).to_contain_text("12月31日")
        create(p, "需要顺延 今天截止")
        create(p, "当天完成", "毕业设计")
        done(p, "当天完成").click()
        expect(done(p, "当天完成", True)).to_be_checked()
        synced(p)
        p.clock.set_fixed_time(start + dt.timedelta(seconds=4))
        p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        expect(p.locator(".hero-date")).to_contain_text("1月1日")
        expect(p.locator(".task-row")).to_have_count(1)
        expect(p.locator(".task-row")).to_contain_text("顺延 1 天")
        expect(p.locator(".task-row")).to_contain_text("逾期 1 天")
        tap(p, "整理顺延")
        tap(p.locator("dialog"), "明天")
        expect(p.locator(".carried-row .danger")).to_have_text("改期后将晚于截止日")
        tap(p, "调整 1 项")
        expect(p.locator(".task-row")).to_have_count(0)
        tap(p, "撤销")
        expect(p.locator(".task-row")).to_contain_text("顺延 1 天")
        p.clock.set_fixed_time(start + dt.timedelta(days=6))
        p.reload(wait_until="networkidle")
        expect(p.locator(".task-row")).to_have_count(1)
        expect(p.locator(".task-row")).to_contain_text("顺延 6 天")
        done(p, "需要顺延").click()
        expect(done(p, "需要顺延", True)).to_be_checked()
        p.clock.set_fixed_time(start + dt.timedelta(days=7))
        p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        expect(p.locator(".task-row")).to_have_count(0)
        tap(p, "回顾")
        expect(p.locator(".review-stats > button").first).to_contain_text("1 项")
    print("PASS  Shanghai year boundary, long sleep, no clones, completions frozen")


def mobile_ui(browser):
    with device(browser, identity(), width=375, height=780) as c:
        p = visit(c)
        tap(p, "在毕业设计添加任务")
        p.get_by_label("任务名称").fill("写论文摘要 45分钟 !")
        p.get_by_label("任务备注").fill("文献笔记")
        tap(p, "添加子任务")
        step = p.get_by_label("新子任务")
        step.fill("归纳观点")
        step.press("Enter")
        step.fill("复核数据")
        p.get_by_label("重复频率").select_option("daily")
        p.locator(".save-task").click()
        expect(p.locator(".task-row")).to_contain_text("0/2")
        tap(p, "展开子任务 写论文摘要")
        p.get_by_role("checkbox", name="归纳观点").click()
        expect(p.locator(".task-row")).to_contain_text("1/2")
        done(p, "写论文摘要").click()
        expect(done(p, "写论文摘要", True)).to_be_checked()
        tap(p, "撤销")
        expect(done(p, "写论文摘要")).not_to_be_checked()
        tap(p, "更多操作 写论文摘要")
        tap(p, "移到回收站")
        expect(p.locator(".task-row")).to_have_count(0)
        tap(p, "打开清单")
        tap(p, "回收站")
        tap(p, "恢复 写论文摘要")
        close(p)
        close(p)
        expect(p.locator(".task-title")).to_have_text("写论文摘要")
        tap(p, "搜索任务")
        p.get_by_label("搜索关键词").fill("复核数据")
        expect(p.locator("dialog .task-title")).to_have_text("写论文摘要")
        close(p)
        tap(p, "打开清单")
        tap(p, "新增领域")
        p.get_by_label("领域名称").fill("阅读")
        p.locator('button[form="area-form"]').click()
        expect(p.locator("dialog[open]")).to_have_count(1)
        close(p)
        create(p, "读完一本书", "阅读")
        tap(p, "个人设置")
        tap(p, "管理领域")
        p.locator("dialog[open]").last.get_by_text("阅读", exact=True).click()
        tap(p, "归档")
        p.locator("dialog.confirm .primary").click()
        expect(p.locator(".reorder-row", has_text="阅读")).to_have_count(0)
        p.locator("dialog[open]").last.locator(".menu-row", has_text="阅读").click()
        tap(p, "恢复")
        p.locator("dialog.confirm .primary").click()
        expect(p.locator(".reorder-row", has_text="阅读")).to_have_count(1)
        close(p)
        close(p)
        expect(p.locator(".task-title", has_text="读完一本书")).to_be_visible()
        p.locator(".note-card button:visible").click()
        tap(p, "开心")
        p.get_by_label("随记内容").fill("做完了今天的阅读。")
        tap(p, "保存随记")
        expect(p.locator("dialog")).to_have_count(0)
        tap(p, "回顾")
        expect(p.locator(".journal-list")).to_contain_text("今天的阅读")
        tap(p, "今天")
        tap(p, "个人设置")
        p.locator("dialog").get_by_text("同步与备份", exact=False).first.click()
        with p.expect_download() as job:
            p.locator("dialog[open]").last.get_by_text("导出完整备份", exact=False).first.click()
        file = job.value.path()
        content = json.loads(file.read_text(encoding="utf-8"))
        assert content["format"] == "dayisle" and sum(r["kind"] == "task" for r in content["data"]) == 2
        p.locator("input[type=file]").set_input_files(str(file))
        expect(p.locator(".import-options")).to_contain_text("新增 0 条")
        close(p)
        close(p)
        tap(p, "日历")
        with p.expect_download() as job:
            tap(p, "导出日程")
            p.locator("dialog .primary").click()
        calendar = job.value.path().read_text(encoding="utf-8")
        assert "BEGIN:VEVENT" in calendar and "文献笔记" not in calendar and "复核数据" not in calendar
        assert p.evaluate("document.documentElement.scrollWidth===innerWidth")
    print("PASS  mobile editing, subtasks, undo, trash, search, areas, journal, JSON and ICS")


def recovery(browser):
    """Import a real download, preserve unrelated records, and reject an account switch."""
    source, target, outsider = identity(), identity(), identity()
    with device(browser, source) as a, device(browser, target) as b:
        desktop = visit(a)
        create(desktop, "准备申请材料", "校园生活")
        synced(desktop)
        tap(desktop, "个人设置")
        desktop.locator("dialog").get_by_text("同步与备份").first.click()
        with desktop.expect_download() as job:
            desktop.locator("dialog[open]").last.locator(".menu-row",has_text="导出完整备份").click()
        saved = job.value.path()
        phone = visit(b)
        create(phone, "保留原记录")

        def data_sheet():
            tap(phone, "个人设置")
            phone.locator("dialog").get_by_text("同步与备份").first.click()

        def restore(label):
            phone.locator("input[type=file]").set_input_files(str(saved))
            tap(phone, label)
            tap(phone, "确认导入")
            expect(phone.locator(".import-options")).to_have_count(0)
            close(phone)
            close(phone)
            synced(phone)

        data_sheet()
        phone.locator("input[type=file]").set_input_files(
            {"name": "invalid.json", "mimeType": "application/json", "buffer": b'{"format":"other"}'}
        )
        expect(phone.locator(".feedback.error")).to_contain_text("无法读取")
        restore("只添加新记录")
        expect(phone.locator(".task-row")).to_have_count(2)
        done(phone, "准备申请材料").click()
        expect(done(phone, "准备申请材料", True)).to_be_checked()
        synced(phone)
        data_sheet()
        restore("导入并覆盖同编号")
        phone.reload(wait_until="networkidle")
        expect(done(phone, "准备申请材料")).not_to_be_checked()
        expect(done(phone, "保留原记录")).to_be_visible()
        # Simulate a mismatched cursor after restoring a browser profile.
        def owner_change(value):
            return phone.evaluate("""value=>new Promise((ok,bad)=>{
              const req=indexedDB.open('dayisle-v1');
              req.onsuccess=()=>{
                const db=req.result,tx=db.transaction("meta","readwrite");
                const s=tx.objectStore('meta'),lookup=s.get("sync");
                let before;
                lookup.onsuccess=()=>{
                  before=lookup.result;
                  s.put({...before, owner:value},'sync')
                };
                tx.oncomplete=()=>{db.close();ok(before.owner)};
                tx.onabort=()=>bad()
              }
            })""",value)
        before = owner_change("a"*64)
        phone.evaluate("window.dispatchEvent(new Event('online'))")
        expect(phone.locator(".sync-status")).to_have_text("同步已暂停")
        create(phone, "账号切换时本机新增")
        expect(phone.locator(".status-notice")).to_have_text("云端空间不匹配，已暂停同步")
        with device(browser, outsider) as isolated:
            expect(visit(isolated).locator(".task-row")).to_have_count(0)
        owner_change(before)
        sync(phone)
        with device(browser, target) as third:
            expect(visit(third).locator(".task-row")).to_have_count(3)
    print("PASS  reject foreign files, merge, replace, account switch guard and recovery")


def planning(browser):
    now = dt.datetime(2026, 12, 28, 1, 0, tzinfo=dt.timezone.utc)
    with device(browser, identity()) as c:
        p = visit(c, now=now)
        tap(p, "倒排计划")
        p.get_by_label("目标名称").fill("毕业论文答辩")
        tap(p, "汇报答辩")
        p.get_by_role("switch", name="跳过周末").click()
        p.get_by_label("倒排截止", exact=True).fill("2027-01-06")
        p.get_by_label("倒排截止时刻", exact=True).fill("14:00")
        expect(p.locator(".stage")).to_have_count(6)
        expect(p.locator(".stage-date").last).to_contain_text("1月5日")
        first = "毕业论文答辩 · 确认要求与时长"
        tap(p, "创建 6 项任务")
        expect(done(p, first)).to_be_visible()
        tap(p, "下个月")
        expect(p.locator(".month-cell .deadline-dot")).to_have_count(1)
        tap(p, "搜索任务")
        p.get_by_label("搜索关键词").fill("毕业论文答辩")
        expect(p.locator("dialog .task-title")).to_have_count(6)
        p.locator("dialog .task-title", has_text="完成汇报").click()
        expect(p.get_by_label("截止日期", exact=True)).to_have_value("2027-01-06")
        expect(p.get_by_label("截止时刻", exact=True)).to_have_value("14:00")
        close(p)
        close(p)
        tap(p, "今天")
        create(p, "09:00 固定会议 30分钟")
        tap(p, "智能排程")
        expect(p.locator(".schedule-list > div")).to_have_count(2)
        expect(p.locator(".slot-state.fixed")).to_have_text("已定")
        expect(p.locator(".schedule-list > div", has_text=first)).to_contain_text("09:35")
        tap(p, "应用排程")
        expect(p.locator(".task-row", has_text=first)).to_contain_text("09:35")
        expect(p.locator(".task-row", has_text="固定会议")).to_contain_text("09:00")
        done(p, first).click()
        tap(p, "查看当天进度")
        expect(p.locator("dialog .ring")).to_contain_text("50%")
        tap(p, "记录这一天")
        p.get_by_label("随记内容").fill("不公开的随记")
        tap(p, "保存随记")
        close(p)
        tap(p, "回顾")
        tap(p, "生成周报")
        report = p.get_by_label("小结正文")
        assert first in report.input_value() and "不公开的随记" not in report.input_value()
        p.get_by_label("汇总范围").select_option("a_thesis")
        assert "固定会议" not in report.input_value()
        p.get_by_role("switch", name="包含近期待办").click()
        with p.expect_download() as job:
            tap(p, "下载文档")
        text = job.value.path().read_text(encoding="utf-8")
        assert first in text and "不公开的随记" not in text and "待跟进" not in text
        p.get_by_role("switch", name="附上个人随记").click()
        assert "不公开的随记" in report.input_value()
        close(p)
        expect(p.locator("dialog")).to_have_count(0)
        synced(p)
    print("PASS  six milestones, fixed appointment, smart schedule, private journal and scoped report")


def bulk(browser):
    # First load must page past 96 records without duplicating or losing tasks.
    user = identity()
    with device(browser, user, width=1300, height=880) as first:
        p = visit(first)
        for batch in ["甲", "乙"]:
            tap(p, "批量添加")
            field = p.get_by_label("批量输入")
            field.fill("\n".join(f"{batch}组事项 {i:02d} #实习" for i in range(55)))
            tap(p, "添加 55 项任务")
            expect(p.locator("dialog")).to_have_count(0)
            expect(p.locator(".sync-status")).to_have_text("云端已同步", timeout=30000)
        expect(p.locator(".task-row")).to_have_count(110)
        with device(browser, user, width=375, height=790) as second:
            phone = visit(second)
            expect(phone.locator(".task-row")).to_have_count(110)
            assert set(phone.locator(".task-title").all_text_contents()) == {
                f"{batch}组事项 {i:02d}" for batch in ["甲", "乙"] for i in range(55)
            }
            done(phone, "乙组事项 54").click()
            expect(done(phone, "乙组事项 54", True)).to_be_checked()
            synced(phone)
            sync(p)
            expect(done(p, "乙组事项 54", True)).to_be_checked()
            assert phone.evaluate("document.documentElement.scrollWidth===innerWidth")
    print("PASS  110 tasks across multiple upload and download pages, round-trip edits")


def focus(browser):
    with device(browser, identity()) as c:
        start = dt.datetime(2027, 2, 2, 1, 10, tzinfo=dt.timezone.utc)
        p = visit(c, now=start)
        create(p, "测量专注")
        tap(p, "更多操作 测量专注")
        tap(p, "专注这件事")
        tap(p, "自定义")
        p.get_by_label("自定义分钟数").fill("1")
        tap(p, "开始专注")
        expect(p.locator(".active-task")).to_have_text("测量专注")
        p.clock.set_fixed_time(start + dt.timedelta(seconds=20))
        tap(p, "暂停")
        expect(p.locator(".time-digits")).to_contain_text("00:40")
        p.clock.set_fixed_time(start + dt.timedelta(seconds=60))
        tap(p, "继续")
        p.clock.set_fixed_time(start + dt.timedelta(seconds=112))
        p.reload(wait_until="networkidle")
        tap(p, "专注")
        expect(p.locator(".log-list")).to_contain_text("测量专注")
        expect(p.locator(".focus-stat")).to_contain_text("1 轮")
        tap(p, "将任务标记为完成")
        tap(p, "今天")
        expect(done(p, "测量专注", True)).to_be_checked()
    print("PASS  pause, resume, cold restart after focus, task attribution")


# A stoppable HTTP server tests a genuinely unreachable origin. This avoids
# Playwright's WebKit offline emulation short-circuiting navigation before SW.
class Proxy(http.server.BaseHTTPRequestHandler):
    def run_request(self):
        if self.path == "/manifest.webmanifest" and self.server.require_session:
            authorized = "dayisle_test=allow" in self.headers.get("cookie", "")
            self.server.manifest_requests.append(authorized)
            if not authorized:
                self.send_error(401)
                return
        conn = http.client.HTTPConnection("127.0.0.1", 8787, timeout=18)
        incoming = self.rfile.read(int(self.headers.get("content-length", "0")))
        excluded = ["host", "accept-encoding", "connection", "transfer-encoding", "upgrade"]
        headers = {k: v for k, v in self.headers.items() if k.lower() not in excluded}
        conn.request(self.command, self.path, incoming, headers)
        res = conn.getresponse()
        result = res.read()
        self.send_response(res.status)
        for k, v in res.getheaders():
            if k.lower() not in [
                "connection",
                "content-length",
                "transfer-encoding",
                "cache-control",
                "expires",
            ]:
                self.send_header(k, v)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(result)))
        self.end_headers()
        try:
            self.wfile.write(result)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass
        finally:
            conn.close()

    def log_message(self, *args):
        pass

    do_GET = do_POST = run_request


def boot(port=0, *, require_session=False):
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), Proxy)
    server.require_session = require_session
    server.manifest_requests = []
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def stop(server):
    if server:
        server.shutdown()
        server.server_close()


def installation(browser):
    server = boot(require_session=True)
    url = f"http://127.0.0.1:{server.server_port}/"
    try:
        with device(browser, identity()) as c:
            c.add_cookies([{"name": "dayisle_test", "value": "allow", "url": url, "httpOnly": True}])
            p = visit(c, url)
            manifest = p.locator('head link[rel="manifest"]')
            expect(manifest).to_have_count(1)
            expect(manifest).to_have_attribute("crossorigin", "use-credentials")
            expect(manifest).to_have_attribute("href", "/manifest.webmanifest")
            expect(p.locator('head link[rel="apple-touch-icon"]')).to_have_attribute(
                "href", "/apple-touch-icon.png"
            )
            for key in ("apple-mobile-web-app-capable", "mobile-web-app-capable"):
                expect(p.locator(f'head meta[name="{key}"]')).to_have_attribute("content", "yes")
            expect(p.locator('head meta[name="apple-mobile-web-app-title"]')).to_have_attribute(
                "content", "日屿"
            )
            p.wait_for_function("!!navigator.serviceWorker.controller", timeout=30_000)
            assert server.manifest_requests and all(server.manifest_requests)
            config = p.evaluate("async()=> (await caches.match('/manifest.webmanifest')).json()")
            assert config["display"] == "standalone" and config["start_url"] == "/"
            assert {item["sizes"] for item in config["icons"]} >= {"192x192", "512x512"}
            hits = p.evaluate(
                "async()=> Promise.all(['/','/apple-touch-icon.png','/api/sync','/api/info'].map(async path=>!!(await caches.match(path,{ignoreVary:true}))))"
            )
            assert hits == [True, True, False, False]
            tap(p, "个人设置")
            p.locator("dialog").get_by_text("同步与备份").first.click()
            expect(p.locator(".offline-label")).to_have_text("离线可用")
    finally:
        stop(server)
    print("PASS  authenticated manifest, single Apple metadata, icons, shell and private cache exclusions")


def offline(browser):
    server = boot()
    port = server.server_port
    url = f"http://127.0.0.1:{port}/"
    account = identity()
    try:
        with device(browser, account) as c:
            page = visit(c, url)
            page.wait_for_function("!!navigator.serviceWorker.controller", timeout=30_000)
            create(page, "实验文档")
            synced(page)
            stop(server)
            server = None
            with socket.socket() as sock:
                assert sock.connect_ex(("127.0.0.1", port)) != 0
            page.close()
            p = c.new_page()
            p.set_default_timeout(14_000)
            r = p.goto(url, wait_until="networkidle")
            assert r.from_service_worker
            done(p, "实验文档").click()
            create(p, "断网时新建", "毕业设计")
            p.reload(wait_until="networkidle")
            expect(done(p, "实验文档", True)).to_be_checked()
            expect(done(p, "断网时新建")).to_be_visible()
            server = boot(port)
            p.reload(wait_until="networkidle")
            synced(p)
            with device(browser, account, width=1280, height=900) as second:
                pc = visit(second, url)
                expect(done(pc, "实验文档", True)).to_be_checked()
                expect(done(pc, "断网时新建")).to_be_visible()
    finally:
        stop(server)
    print("PASS  origin shut down, offline cold start, write, reload, second-device reconciliation")


if __name__ == "__main__":
    import traceback

    failed = []
    cases = {
        "auth": check_auth,
        "conflict": check_conflicts,
        "midnight": midnight,
        "mobile": mobile_ui,
        "recovery": recovery,
        "planning": planning,
        "bulk": bulk,
        "focus": focus,
        "install": installation,
        "offline": offline,
    }
    engine = sys.argv[1] if len(sys.argv) >= 2 else "chromium"
    with sync_playwright() as p:
        br = getattr(p, engine).launch(headless=True)
        try:
            for label in sys.argv[2:] or cases:
                print("RUN", engine, label, flush=True)
                try:
                    cases[label](br)
                except Exception:
                    failed.append(label)
                    traceback.print_exc()
        finally:
            br.close()
    if failed:
        raise SystemExit("Failed: " + ", ".join(failed))
    print("ALL PASS", engine)
