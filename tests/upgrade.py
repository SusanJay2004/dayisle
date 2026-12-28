"""Two production worker versions on a loopback-only origin, including a failed rollout."""
from pathlib import Path
import http.server
import sys
import threading
import re
import time

from playwright.sync_api import expect, sync_playwright

from browser import Proxy, create, device, done, identity, stop, synced, tap, visit


class UpgradeServer(Proxy):
    def do_GET(self):
        if self.server.broken and self.path.startswith("/assets/"):
            self.send_error(503)
            return
        if self.path not in ["/sw.js","/"] or self.server.current:
            return self.run_request()
        local = Path(__file__).resolve().parents[1] / "dist" / "client"
        name = "sw.js" if self.path == "/sw.js" else "index.html"
        old = (local / name).read_text(encoding="utf8")
        marker = re.search(r'dayisle-build" content="([a-f0-9]+)"',(local/"index.html").read_text(encoding="utf8"))[1]
        old = old.replace(marker,"0000000000000001").encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/javascript" if name=="sw.js" else "text/html")
        self.send_header("Content-Length", str(len(old)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(old)


def verify(browser):
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), UpgradeServer)
    server.current = False
    server.broken = False
    server.require_session = False
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url=f"http://127.0.0.1:{server.server_port}/"
    try:
        with device(browser, identity()) as context:
            page = visit(context,url)
            page.wait_for_function("!!navigator.serviceWorker.controller", timeout=30_000)
            create(page, "升级前建立")
            synced(page)
            tap(page, "新建任务")
            page.get_by_label("任务名称", exact=True).fill("升级前尚未保存")
            first = page.evaluate("caches.keys()")
            assert len(first) == 1 and "0000000000000001" in first[0]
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
            page.wait_for_function("async()=> !(await caches.keys()).some(c=>c.includes('0000000000000001'))",timeout=35000)
            expect(page.get_by_label("任务名称", exact=True)).to_have_value("升级前尚未保存")
            with page.expect_navigation(wait_until="networkidle",timeout=30000):
                page.locator(".save-task").click()
            expect(done(page,"升级前建立")).to_be_visible()
            expect(done(page,"升级前尚未保存")).to_be_visible()
            synced(page)
            second=page.evaluate("caches.keys()")
            assert len(second)==1 and second!=first,second
            assert "0000000000000001" not in page.locator('meta[name="dayisle-build"]').get_attribute("content")
            started=time.monotonic()
            page.evaluate("window.dispatchEvent(new Event('pageshow'))")
            page.wait_for_load_state("networkidle")
            assert time.monotonic()-started<15
            print("PASS",browser.browser_type.name,"broken deploy, reconnect, uninterrupted draft, automatic adoption, data and cache replacement")
    finally:
        stop(server)


if __name__ == "__main__":
    with sync_playwright() as pl:
        for name in sys.argv[1:] or ["chromium","webkit"]:
            engine=getattr(pl,name).launch(headless=True)
            try:
                verify(engine)
            finally:
                engine.close()
