"""Use two isolated clients against a local production build on port 8787."""
import copy
import datetime as dt
import json
import sys

from playwright.sync_api import expect, sync_playwright

from browser import button, close, create, device, done, identity, sync, synced, tap, visit
from migration import fixture, settings


def top(page):
    return page.locator("dialog[open]").last


def snapshot(page):
    settings(page, "同步与备份")
    with page.expect_download() as job:
        top(page).locator(".menu-row", has_text="导出完整备份").click()
    data = json.loads(job.value.path().read_text(encoding="utf-8"))["data"]
    close(page)
    close(page)
    return {row["id"]: row for row in data}


def check_moves(browser):
    with device(browser, None, width=375, height=812) as context:
        page = visit(context)
        create(page, "待审稿件")
        create(page, "已交稿件")
        done(page, "已交稿件").click()
        expect(done(page, "已交稿件", True)).to_be_checked()
        # A default area can be renamed from Settings, not just through hover.
        settings(page, "管理领域")
        tap(top(page), "编辑 实习工作")
        field = page.get_by_label("领域名称", exact=True)
        field.fill("毕业设计")
        tap(top(page), "保存")
        expect(page.get_by_role("alert")).to_contain_text("同名")
        field.fill("工作室")
        tap(top(page), "保存")
        expect(button(top(page), "编辑 工作室")).to_be_visible()
        close(page)
        close(page)
        page.reload(wait_until="networkidle")
        expect(button(page, "编辑领域 工作室")).to_be_visible()
        assert button(page, "编辑领域 工作室").bounding_box()["height"] >= 40
        tap(page, "编辑领域 工作室")
        tap(top(page), "移动任务")
        expect(button(top(page), "移动 2 项任务")).to_be_disabled()
        tap(top(page), "只选待办")
        tap(top(page), "毕业设计")
        tap(top(page), "移动 1 项任务")
        expect(page.locator("dialog")).to_have_count(0)
        group = page.locator(".task-group").filter(has_text="毕业设计")
        expect(done(group, "待审稿件")).to_be_visible()
        expect(done(group, "已交稿件", True)).to_have_count(0)
        tap(page, "撤销")
        expect(done(group, "待审稿件")).to_have_count(0)
        tap(page, "编辑领域 工作室")
        tap(top(page), "移动任务")
        tap(top(page), "新建领域")
        page.get_by_label("领域名称", exact=True).fill("期刊")
        top(page).locator('button[form="area-form"]').click()
        expect(button(top(page), "期刊")).to_have_attribute("aria-pressed", "true")
        top(page).get_by_role("switch", name="同时移除原领域").click()
        tap(top(page), "合并领域")
        expect(page.locator("dialog")).to_have_count(0)
        expect(button(page, "编辑领域 工作室")).to_have_count(0)
        journal = page.locator(".task-group").filter(has_text="期刊")
        expect(done(journal, "待审稿件")).to_be_visible()
        expect(done(journal, "已交稿件", True)).to_be_visible()
        tap(page, "编辑领域 期刊")
        tap(top(page), "删除领域")
        tap(top(page), "取消")
        expect(page.get_by_label("领域名称", exact=True)).to_have_value("期刊")
        tap(top(page), "删除领域")
        tap(top(page), "只删除领域")
        expect(page.locator("dialog")).to_have_count(0)
        other = page.locator(".task-group").filter(has_text="其他")
        expect(done(other, "待审稿件")).to_be_visible()
        expect(done(other, "已交稿件", True)).to_be_visible()
        page.reload(wait_until="networkidle")
        expect(button(page, "编辑领域 期刊")).to_have_count(0)
        expect(done(other, "待审稿件")).to_be_visible()
        print("PASS", browser.browser_type.name, "rename, duplicate, selected move, undo, new target, merge, keep")


def check_trash(phone_engine, desktop_engine):
    account = identity()
    sample = copy.deepcopy(fixture)
    report = sample["data"][2]
    report["remind"] = 73
    # A move/deletion spanning more than one upload page, plus independent trash.
    for i in range(14):
        task = dict(report, id=f"t_batch_{i}", title=f"资料 {i}", due=None, dueTime=None)
        if i < 4:
            task["done"] = sample["created"]
        if i == 13:
            task["trashed"] = sample["created"]
        sample["data"].append(task)
    with device(phone_engine, account) as a, device(desktop_engine, account, width=1300, height=900) as b:
        phone = visit(a)
        settings(phone, "同步与备份")
        phone.locator("input[type=file]").set_input_files({
            "name": "fixture.json", "mimeType": "application/json", "buffer": json.dumps(sample).encode()
        })
        tap(phone, "导入并覆盖同编号")
        tap(phone, "确认导入")
        expect(phone.locator(".import-options")).to_have_count(0)
        close(phone)
        close(phone)
        sync(phone)
        original = snapshot(phone)
        pc = visit(b)
        expect(done(pc, "旧版报告")).to_be_visible()

        def remove_all():
            tap(phone, "编辑领域 实习旧档")
            tap(top(phone), "删除领域")
            tap(top(phone), "连同任务一起删除")
            expect(top(phone)).to_contain_text("14 项任务")
            tap(top(phone), "领域和任务移入回收站")
            expect(phone.locator("dialog")).to_have_count(0)
            expect(button(phone, "编辑领域 实习旧档")).to_have_count(0)

        a.set_offline(True)
        remove_all()
        tap(phone, "撤销")
        expect(done(phone, "旧版报告")).to_be_visible()
        remove_all()
        phone.reload(wait_until="networkidle")
        expect(done(phone, "旧版报告")).to_have_count(0)
        a.set_offline(False)
        sync(phone)
        sync(pc)
        expect(button(pc, "编辑领域 实习旧档")).to_have_count(0)
        settings(pc, "回收站")
        expect(pc.locator(".trash-group")).to_contain_text("14 项任务")
        expect(button(pc, "恢复 资料 13")).to_be_visible()
        pc.locator(".trash-group summary").click()
        expect(pc.locator(".trash-group details p")).to_have_count(14)
        tap(pc, "恢复领域 实习旧档")
        expect(pc.locator(".trash-group")).to_have_count(0)
        close(pc)
        close(pc)
        sync(pc)
        sync(phone)
        expect(done(phone, "旧版报告")).to_be_visible()
        result = snapshot(phone)
        assert result.keys() == original.keys()
        for key, old in original.items():
            if key == "a_work":
                assert result[key].get("trashed") is None
                result[key].pop("trashed", None)
            assert result[key] == old, key
        remove_all()
        settings(phone, "回收站")
        tap(phone, "彻底删除领域 实习旧档")
        tap(top(phone), "取消")
        expect(phone.locator(".trash-group")).to_have_count(1)
        tap(phone, "彻底删除领域 实习旧档")
        tap(top(phone), "彻底删除")
        expect(phone.locator(".trash-group")).to_have_count(0)
        tap(phone, "恢复 资料 13")
        close(phone)
        close(phone)
        result = snapshot(phone)
        assert "a_work" not in result and "t_v1_example" not in result
        assert result["t_batch_13"]["area"] is None and result["t_batch_13"]["trashed"] is None
        assert result["l_example"] == original["l_example"]
        assert result["j_2026-12-27"] == original["j_2026-12-27"]
        print("PASS", phone_engine.browser_type.name, "offline bulk delete, undo, cloud restore, purge isolation")


def check_time(browser):
    start = dt.datetime(2026, 12, 29, tzinfo=dt.timezone.utc)
    with device(browser, None, zone="America/New_York") as c:
        p = c.new_page()
        p.clock.install(time=start + dt.timedelta(hours=8, minutes=59, seconds=10))
        p.goto("http://127.0.0.1:8787/", wait_until="networkidle")
        expect(p.locator("html")).to_have_attribute("data-theme", "light")
        p.clock.fast_forward(60_000)
        expect(p.locator("html")).to_have_attribute("data-theme", "sunset")
        p.clock.fast_forward(3 * 3600_000)
        expect(p.locator("html")).to_have_attribute("data-theme", "dark")
        print("PASS", browser.browser_type.name, "foreground clock runs without resume or reload")
    with device(browser, None, zone="America/Los_Angeles", width=320, height=650) as c:
        p = visit(c, now=start)
        html = p.locator("html")
        expect(html).to_have_attribute("data-theme", "light")
        tap(p, "个人设置")
        expect(button(top(p), "北京时间自动切换")).to_have_attribute("aria-pressed", "true")
        expect(top(p).locator(".theme-modes")).to_contain_text("北京时间 08:00")
        assert p.evaluate("document.documentElement.scrollWidth") == 320
        close(p)
        tap(p, "新建任务")
        field = p.get_by_label("任务名称", exact=True)
        field.fill("跨时段草稿")
        c.set_offline(True)
        for hour, expected in [(9, "sunset"), (12, "dark"), (22, "light")]:
            p.clock.set_fixed_time(start + dt.timedelta(hours=hour))
            p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
            expect(html).to_have_attribute("data-theme", expected)
            expect(field).to_have_value("跨时段草稿")
        p.locator(".save-task").click()
        expect(done(p, "跨时段草稿")).to_be_visible()
        tap(p, "个人设置")
        tap(top(p), "跟随系统")
        expect(html).to_have_attribute("data-theme", "aurora-day")
        p.emulate_media(color_scheme="dark")
        expect(html).to_have_attribute("data-theme", "aurora-night")
        expect(p.locator(".group-name").first).to_have_css("color", "rgb(239, 248, 255)")
        p.reload(wait_until="networkidle")
        expect(html).to_have_attribute("data-theme", "aurora-night")
        expect(done(p, "跨时段草稿")).to_be_visible()
        tap(p, "个人设置")
        tap(top(p), "晚霞")
        p.emulate_media(color_scheme="light")
        p.reload(wait_until="networkidle")
        expect(html).to_have_attribute("data-theme", "sunset")
        tap(p, "个人设置")
        tap(top(p), "北京时间自动切换")
        expect(html).to_have_attribute("data-theme", "light")
        print("PASS", browser.browser_type.name, "Beijing from LA, 320px, offline, draft, system, fixed")

    with device(browser, None, zone="Pacific/Honolulu") as c:
        c.add_init_script("""const original = Intl.DateTimeFormat;
            Intl.DateTimeFormat = new Proxy(original,{construct(target,args) {
              if(args[1]?.timeZone==='Asia/Shanghai') throw new RangeError('unsupported zone');
              return Reflect.construct(target,args);
            }});""")
        p = visit(c, now=start)
        expect(p.locator(".hero-date")).to_contain_text("12月29日")
        expect(p.locator("html")).to_have_attribute("data-theme", "aurora-day")
        p.emulate_media(color_scheme="dark")
        expect(p.locator("html")).to_have_attribute("data-theme", "aurora-night")
        tap(p, "个人设置")
        expect(p.locator(".theme-caption")).to_contain_text("已跟随系统")
        print("PASS", browser.browser_type.name, "unavailable timezone uses system, calendar stays UTC+8")


if __name__ == "__main__":
    with sync_playwright() as pw:
        webkit = pw.webkit.launch(headless=True)
        chromium = pw.chromium.launch(headless=True)
        try:
            for phone, pc in ((webkit, chromium), (chromium, webkit)):
                for case in sys.argv[1:] or ["time", "move", "trash"]:
                    if case == "time":
                        check_time(phone)
                    if case == "move":
                        check_moves(phone)
                    if case == "trash":
                        check_trash(phone, pc)
        finally:
            webkit.close()
            chromium.close()
