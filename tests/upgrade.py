"""Exercise registration recovery and two production worker versions on loopback."""
from contextlib import contextmanager
from pathlib import Path
import http.server
import sys
import threading
import re
import time

from playwright.sync_api import expect, sync_playwright

from browser import Proxy, close, create, device, done, identity, stop, synced, tap, visit


OLD_BUILD = "0000000000000001"
CLIENT = Path(__file__).resolve().parents[1] / "dist" / "client"


class UpgradeServer(Proxy):
    def do_GET(self):
        if self.path == "/sw.js" and self.server.worker_unavailable:
            self.server.failed_registration.set()
            self.send_error(503)
            return
        if self.server.broken and self.path.startswith("/assets/"):
            self.send_error(503)
            return
        if self.path not in ["/sw.js","/"] or self.server.current:
            return self.run_request()
        name = "sw.js" if self.path == "/sw.js" else "index.html"
        old = (CLIENT / name).read_text(encoding="utf8")
        old = old.replace(self.server.build, OLD_BUILD).encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/javascript" if name=="sw.js" else "text/html")
        self.send_header("Content-Length", str(len(old)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(old)


@contextmanager
def upgrade_site():
    html = (CLIENT / "index.html").read_text(encoding="utf8")
    build = re.search(r'dayisle-build" content="([a-f0-9]{16})"', html)[1]
    assert build != OLD_BUILD
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), UpgradeServer)
    server.build = build
    server.current = False
    server.broken = False
    server.require_session = False
    server.worker_unavailable = False
    server.failed_registration = threading.Event()
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield server, f"http://127.0.0.1:{server.server_port}/"
    finally:
        stop(server)


def verify_first_install(browser):
    with upgrade_site() as (server, url), device(browser, None) as context:
        # Fail the actual script request, not just an install-time asset fetch.
        server.worker_unavailable = True
        page = visit(context, url)
        page.evaluate("window.firstDocument = true")
        create(page, "首次离线资源准备失败时保存")
        tap(page, "个人设置")
        page.locator("dialog .menu-row", has_text="同步与备份").first.click()
        status = page.locator(".offline-label")
        expect(status).to_contain_text("离线资源未就绪")
        assert server.failed_registration.is_set()
        assert not page.evaluate("!!navigator.serviceWorker.controller")

        server.worker_unavailable = False
        page.evaluate("window.dispatchEvent(new Event('online'))")
        page.wait_for_function("!!navigator.serviceWorker.controller", timeout=30_000)
        expect(status).to_have_text("离线可用")
        assert page.evaluate("window.firstDocument === true"), "Registration retry reloaded the page"
        assert page.evaluate("caches.keys()") == ["dayisle-shell-" + OLD_BUILD]
        close(page)
        close(page)
        expect(done(page, "首次离线资源准备失败时保存")).to_be_visible()
        print("PASS", browser.browser_type.name, "first registration failed, online recovery without reload")


def verify_focus(browser):
    with upgrade_site() as (server, url), device(browser, None) as context:
        page = visit(context, url)
        page.wait_for_function("!!navigator.serviceWorker.controller", timeout=30_000)
        create(page, "仅保存在本机的任务")
        build = page.locator('meta[name="dayisle-build"]')
        expect(build).to_have_attribute("content", OLD_BUILD)
        assert page.evaluate("caches.keys()") == ["dayisle-shell-" + OLD_BUILD]

        # Keep this page visible and online. Only window focus announces the change.
        server.current = True
        with page.expect_navigation(wait_until="networkidle", timeout=35_000):
            page.evaluate("window.dispatchEvent(new Event('focus'))")
        expect(build).to_have_attribute("content", server.build)
        expect(done(page, "仅保存在本机的任务")).to_be_visible()
        expect(page.locator(".sync-status")).to_have_text("仅存本机")
        assert page.evaluate("caches.keys()") == ["dayisle-shell-" + server.build]
        tap(page, "个人设置")
        expect(page.locator(".app-version")).to_contain_text("版本 " + server.build[:8])
        close(page)
        print("PASS", browser.browser_type.name, "focus-only update preserved local data")


def verify(browser):
    with upgrade_site() as (server, url):
        with device(browser, identity()) as context:
            page = visit(context,url)
            page.wait_for_function("!!navigator.serviceWorker.controller", timeout=30_000)
            create(page, "升级前建立")
            synced(page)
            tap(page, "新建任务")
            page.get_by_label("任务名称", exact=True).fill("升级前尚未保存")
            first = page.evaluate("caches.keys()")
            assert first == ["dayisle-shell-" + OLD_BUILD]
            server.current = True
            server.broken = True
            page.evaluate("""async()=>{
              let reg=await navigator.serviceWorker.ready;
              reg.addEventListener('updatefound',()=>{
                let worker=reg.installing;
                worker?.addEventListener('statechange',()=>{
                  if(worker.state==='redundant')window.failedUpdate=true
                })
              });
              document.dispatchEvent(new Event('visibilitychange'))
            }""")
            page.wait_for_function("!!window.failedUpdate",timeout=35_000)
            assert first[0] in page.evaluate("caches.keys()")
            expect(page.get_by_label("任务名称", exact=True)).to_have_value("升级前尚未保存")
            server.broken = False
            page.evaluate("window.dispatchEvent(new Event('online'))")
            page.wait_for_function("async old => !(await caches.keys()).includes(old)", arg=first[0], timeout=35000)
            expect(page.get_by_label("任务名称", exact=True)).to_have_value("升级前尚未保存")
            with page.expect_navigation(wait_until="networkidle",timeout=30000):
                page.locator(".save-task").click()
            expect(done(page,"升级前建立")).to_be_visible()
            expect(done(page,"升级前尚未保存")).to_be_visible()
            synced(page)
            second=page.evaluate("caches.keys()")
            assert second == ["dayisle-shell-" + server.build], second
            expect(page.locator('meta[name="dayisle-build"]')).to_have_attribute("content", server.build)
            started=time.monotonic()
            page.evaluate("window.dispatchEvent(new Event('pageshow'))")
            page.wait_for_load_state("networkidle")
            assert time.monotonic()-started<15
            print("PASS",browser.browser_type.name,"broken deploy, reconnect, uninterrupted draft, automatic adoption, data and cache replacement")


if __name__ == "__main__":
    with sync_playwright() as pl:
        for name in sys.argv[1:] or ["chromium","webkit"]:
            engine=getattr(pl,name).launch(headless=True)
            try:
                verify_first_install(engine)
                verify_focus(engine)
                verify(engine)
            finally:
                engine.close()
