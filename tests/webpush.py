"""Opt-in real Web Push test using our own disposable Firefox recipient.

Run on loopback or an explicitly supplied HTTPS deployment you own. Only
synthetic data is used. The push travels via Mozilla's push service.
"""
from __future__ import annotations
from datetime import datetime, timezone, timedelta
import os
import time
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from browser import ORIGIN, identity, visit, tap, button, close, synced

SH=timezone(timedelta(hours=8))
getAlerts="""async()=> (await (await navigator.serviceWorker.ready).getNotifications()).map(n=>{
  const data={title:n.title,body:n.body,task:n.data?.task,tag:n.tag};
  n.close();
  return data;
})"""
def run(origin):
    url=urlsplit(origin)
    if url.scheme!="https" and url.hostname not in {"127.0.0.1","localhost"}:
        raise RuntimeError("Use localhost or your HTTPS site")
    with sync_playwright() as pl:
        engine=pl.firefox.launch(headless=True,firefox_user_prefs={
            "dom.push.enabled":True,"dom.push.connection.enabled":True,
            "dom.push.serverURL":"wss://push.services.mozilla.com/",
            "dom.webnotifications.enabled":True,"dom.webnotifications.serviceworker.enabled":True,
            "permissions.default.desktop-notification":1,
        })
        c=engine.new_context(locale="zh-CN",timezone_id="Asia/Shanghai",permissions=["notifications"],reduced_motion="reduce")
        c.identity=identity()
        blank=c.new_page()
        page=visit(c,origin)
        page.set_default_timeout(40000)
        try:
            page.wait_for_function("!!navigator.serviceWorker.controller",timeout=35000)
            tap(page,"个人设置")
            page.locator("dialog .menu-row",has_text="截止提醒").first.click()
            tap(page,"允许并开启通知")
            expect(button(page,"发送测试通知")).to_be_visible(timeout=50000)
            print("PASS Firefox permission and live subscription registered")
            tap(page,"发送测试通知")
            expect(page.locator(".notice-settings .push-actions [role='status']")).to_be_visible(timeout=35000)
            page.wait_for_function("async()=> (await (await navigator.serviceWorker.ready).getNotifications()).length>0",timeout=35000)
            assert any("通知已开启" in n["title"] for n in page.evaluate(getAlerts))
            print("PASS real test Web Push received")
            close(page);close(page)
            fire=(datetime.now(SH)+timedelta(minutes=2)).replace(second=0,microsecond=0)
            deadline=fire+timedelta(minutes=3)
            label="后台通知验证"
            tap(page,"在实习工作添加任务")
            page.get_by_label("任务名称",exact=True).fill(label)
            page.get_by_label("截止日期",exact=True).fill(deadline.strftime("%Y-%m-%d"))
            page.get_by_label("截止时刻",exact=True).fill(deadline.strftime("%H:%M"))
            page.get_by_label("此任务提醒").select_option("custom")
            page.get_by_label("自定义提前量").fill("3")
            expect(page.locator(".reminder-field .hint")).to_contain_text(fire.strftime("%H:%M"))
            page.locator(".save-task").click()
            synced(page)
            page.close()
            assert c.pages==[blank] and blank.url=="about:blank"
            print("ALL APP TABS CLOSED",datetime.now(SH).isoformat(),"scheduled for",fire.isoformat(),flush=True)
            # Nobody loads the app or touches the API during this period.
            while time.time()<fire.timestamp()+48:
                blank.wait_for_timeout(int(min(15000,max(50,(fire.timestamp()+48-time.time())*1000))))
            page=visit(c,origin)
            alerts=page.evaluate(getAlerts)
            print("Reopened",datetime.now(SH).isoformat(),"existing alerts",len(alerts))
            assert len(alerts)==1, "A single scheduled alert should already be present"
            item=alerts[0]
            assert item["task"].startswith("t_") and "截止提醒" in item["title"]
            assert deadline.strftime("%H:%M") in item["body"]
            assert label not in item["body"]+item["title"]
            print("PASS one real scheduled alert while all app clients were closed")
            page.goto(origin+"#task="+item["task"])
            expect(page.get_by_label("任务名称",exact=True)).to_have_value(label)
            close(page)
            print("PASS alert task lookup")
        finally:
            try:
                if page.is_closed():page=visit(c,origin)
                page.set_default_timeout(5000)
                while page.locator("dialog[open]").count():close(page)
                tap(page,"个人设置")
                page.locator("dialog .menu-row",has_text="截止提醒").first.click()
                if button(page,"关闭本机通知").count():
                    tap(page,"关闭本机通知")
                    expect(button(page,"允许并开启通知")).to_be_visible(timeout=20000)
                    print("PASS test device unsubscribed")
            finally:
                c.close()
                engine.close()

if __name__=="__main__":
    run(os.environ.get("DAYISLE_TEST_ORIGIN",ORIGIN))
