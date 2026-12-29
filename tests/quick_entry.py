"""Regression checks for quick entry on two disposable clients at localhost."""
import datetime as dt
import sys

from playwright.sync_api import expect, sync_playwright

from area_appearance import snapshot, top
from browser import button, create, device, done, identity, synced, tap, visit

# Wednesday morning in Shanghai. It is still Tuesday on the test device.
NOW = dt.datetime(2026, 12, 30, 2, tzinfo=dt.timezone.utc)
TITLE = "整理第 8 周的周二及周五课堂笔记"


def check(browser):
    user = identity()
    with device(browser, user, width=375, height=812, zone="America/Los_Angeles") as client:
        page = visit(client, now=NOW)
        create(page, "原有事项 今天截止")
        synced(page)
        before = snapshot(page)
        tap(page, "在实习工作添加任务")
        field = page.get_by_label("任务名称", exact=True)
        field.fill(TITLE)
        plan = top(page).locator(".form-field").filter(has_text="计划日期").first
        expect(button(plan, "今天")).to_have_attribute("aria-pressed", "true", timeout=2500)
        expect(button(top(page), "保留原文")).to_have_count(0)
        page.locator(".save-task").click()
        expect(done(page, TITLE)).to_be_visible()
        # A calendar choice made before typing should also survive the next keystroke.
        tap(page, "在实习工作添加任务")
        calendar = top(page).get_by_label("计划日期", exact=True)
        calendar.fill("2027-01-09")
        field.fill("周二 课程提纲")
        expect(calendar).to_have_value("2027-01-09")
        field.fill("准备周二的课程提纲")
        expect(calendar).to_have_value("2027-01-09")
        page.locator(".save-task").click()
        expect(page.locator("dialog")).to_have_count(0)
        tap(page, "在实习工作添加任务")
        field.fill("周二 复核周五的账单 ddl 17:00")
        preview = top(page).locator(".smart-line")
        expect(preview).to_contain_text("1月5日")
        expect(preview).to_contain_text("当天 17:00 截止")
        tap(plan, "今天")
        expect(button(plan, "今天")).to_have_attribute("aria-pressed", "true")
        expect(top(page).get_by_label("截止日期", exact=True)).to_have_value("2026-12-30")
        page.locator(".save-task").click()
        expect(done(page, "周二 复核周五的账单")).to_be_visible()
        tap(page, "在实习工作添加任务")
        field.fill("明天 工作安排")
        tap(top(page), "保留原文")
        expect(button(plan, "今天")).to_have_attribute("aria-pressed", "true")
        page.locator(".save-task").click()
        expect(done(page, "明天 工作安排")).to_be_visible()
        # Editing, copying, and resaving an existing title must bypass parsing.
        page.locator(".task-title", has_text="明天 工作安排").click()
        expect(field).to_have_value("明天 工作安排")
        expect(preview).to_have_count(0)
        expect(button(plan, "今天")).to_have_attribute("aria-pressed", "true")
        tap(top(page), "复制任务")
        expect(top(page)).to_contain_text("复制任务")
        expect(field).to_have_value("明天 工作安排")
        expect(preview).to_have_count(0)
        expect(button(plan, "今天")).to_have_attribute("aria-pressed", "true")
        field.fill("周五 复制的原文")
        page.locator(".save-task").click()
        expect(done(page, "周五 复制的原文")).to_be_visible()
        tap(page, "在实习工作添加任务")
        field.fill("周二 09:00 交稿 截止下周五 16:00")
        top(page).get_by_label("计划时间", exact=True).fill("08:45")
        top(page).get_by_label("截止时刻", exact=True).fill("15:45")
        expect(top(page).get_by_label("计划日期", exact=True)).to_have_value("2027-01-05")
        expect(top(page).get_by_label("截止日期", exact=True)).to_have_value("2027-01-08")
        page.locator(".save-task").click()
        expect(page.locator("dialog")).to_have_count(0)
        tap(page, "批量添加")
        lines = ["准备明天的汇报", "周二 读书", "核对周二及周五的表格 截止周五16:00"]
        top(page).get_by_label("批量输入").fill("\n".join(lines))
        items = top(page).locator(".preview-list > div")
        expect(items.nth(0)).to_contain_text(lines[0])
        expect(items.nth(1)).to_contain_text("1月5日")
        expect(items.nth(2)).to_contain_text("16:00")
        tap(top(page), "全部保留原文")
        expect(items.nth(1)).to_contain_text(lines[1])
        expect(items.nth(2)).to_contain_text(lines[2])
        tap(top(page), "添加 3 项任务")
        expect(page.locator("dialog")).to_have_count(0)
        synced(page)
        after = snapshot(page)
        for key, value in before.items():
            assert after[key] == value, key
        by_title = {v["title"]: v for v in after.values() if v["kind"] == "task"}
        for title in [TITLE, "周二 复核周五的账单", "明天 工作安排", *lines]:
            assert by_title[title]["plan"] == "2026-12-30"
        assert by_title[lines[2]]["due"] is None
        assert by_title["周二 复核周五的账单"]["dueTime"] == "17:00"
        assert by_title["交稿"]["time"] == "08:45"
        assert by_title["交稿"]["dueTime"] == "15:45"
        assert by_title["准备周二的课程提纲"]["plan"] == "2027-01-09"
        assert by_title["准备周二的课程提纲"]["anchor"] == 9
        with device(browser, user, width=320, height=690) as second:
            phone = visit(second, now=NOW)
            expect(done(phone, TITLE)).to_be_visible()
            received = snapshot(phone)
            for key, value in after.items():
                if value["kind"] == "task":
                    assert received[key] == value, key
            second.set_offline(True)
            phone.reload(wait_until="networkidle")
            expect(done(phone, TITLE)).to_be_visible()
            expect(done(phone, lines[1])).to_be_visible()
            print("OK: single, manual overrides, batch, existing data, sync and offline")


if __name__ == "__main__":
    with sync_playwright() as pw:
        engine = sys.argv[1] if len(sys.argv) > 1 else "webkit"
        browser = getattr(pw, engine).launch()
        try:
            check(browser)
        finally:
            browser.close()
