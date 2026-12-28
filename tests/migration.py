"""Migrate the old 1.x shape, then verify personalized reminders in another browser."""
import json
from playwright.sync_api import expect, sync_playwright
from browser import device,identity,visit,close,tap,done,synced,button

# v1 backup format before defaultLead and remind were added.
fixture={"format":"dayisle","version":1,"created":1798000000000,"data":[
    {"kind":"area","id":"a_work","name":"实习旧档","color":"blue","icon":"work","rank":0,"archived":False},
    {"kind":"settings","id":"settings","name":"海鸥","start":"09:00","end":"21:00","gap":10,"focus":28},
    {"kind":"task","id":"t_v1_example","area":"a_work","title":"旧版报告","plan":"2026-01-01","time":"09:15","estimate":25,
     "due":"2029-04-08","dueTime":"17:00","star":True,"repeat":"monthly","anchor":1,"note":"迁移前的内容",
     "steps":[{"id":"s_example","text":"保留子任务","done":True}],"created":1798000000000,"done":None,"trashed":None},
    {"kind":"log","id":"l_example","title":"专注测试","task":"t_v1_example","area":"a_work","ended":1798000000000,"seconds":720},
    {"kind":"journal","id":"j_2026-12-27","day":"2026-12-27","text":"保留随记","mood":4},
]}

def settings(page,label):
    tap(page,"个人设置")
    page.locator("dialog .menu-row",has_text=label).first.click()

def verify(br,second):
    user=identity()
    with device(br,user,width=375,height=812) as ctx:
        p=visit(ctx)
        settings(p,"同步与备份")
        p.locator("input[type=file]").set_input_files({
            "name":"old.json","mimeType":"application/json","buffer":json.dumps(fixture).encode()
        })
        tap(p,"导入并覆盖同编号");tap(p,"确认导入")
        expect(p.locator(".import-options")).to_have_count(0)
        close(p);close(p);synced(p)
        expect(done(p,"旧版报告")).to_be_visible()
        settings(p,"截止提醒")
        select=p.get_by_label("默认提前量",exact=True)
        expect(select).to_have_value("30")
        select.select_option("custom")
        p.get_by_label("自定义提前量").fill("2")
        p.get_by_label("提醒单位").select_option("60")
        tap(p,"保存默认提醒")
        expect(button(p,"保存默认提醒")).to_be_disabled()
        close(p);close(p);synced(p)
        p.locator(".task-title",has_text="旧版报告").click()
        expect(p.get_by_label("此任务提醒")).to_have_value("default")
        expect(p.locator(".reminder-field .hint")).to_contain_text("15:00")
        p.get_by_label("此任务提醒").select_option("custom")
        p.get_by_label("自定义提前量").fill("73")
        expect(p.locator(".reminder-field .hint")).to_contain_text("15:47")
        p.locator(".save-task").click()
        expect(p.locator("dialog[open]")).to_have_count(0)
        synced(p)
        with device(second,user,width=1440,height=910) as ctx2:
            pc=visit(ctx2)
            pc.locator(".task-title",has_text="旧版报告").click()
            expect(pc.get_by_label("自定义提前量")).to_have_value("73")
            expect(pc.get_by_label("任务备注")).to_have_value("迁移前的内容")
            close(pc)
            settings(pc,"同步与备份")
            with pc.expect_download() as d:
                pc.locator("dialog[open]").last.locator(".menu-row",has_text="导出完整备份").click()
            raw=d.value.path().read_text(encoding="utf-8")
            assert "DY2-" not in raw and "endpoint" not in raw
            current={i["id"]:i for i in json.loads(raw)["data"]}
            for item in fixture["data"]:
                for k,v in item.items():assert current[item["id"]][k]==v
            assert current["settings"]["defaultLead"]==120
            assert current["t_v1_example"]["remind"]==73
        p.goto(p.url.split('#')[0]+"#task=t_v1_example")
        expect(p.get_by_label("任务名称",exact=True)).to_have_value("旧版报告")
        p.get_by_label("此任务提醒").select_option("-1")
        expect(p.locator(".reminder-field .hint")).to_have_count(0)
        p.locator(".save-task").click()
        synced(p)
        print("PASS",br.browser_type.name,"v1 migration, all five record types, offsets, deep link, disable and cross-browser restore")

if __name__=="__main__":
    with sync_playwright() as pw:
        a=pw.chromium.launch(headless=True)
        b=pw.webkit.launch(headless=True)
        try:
            verify(a,b)
            verify(b,a)
        finally:
            a.close();b.close()
