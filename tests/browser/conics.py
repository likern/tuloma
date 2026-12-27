"""Optional Playwright smoke test for a built journal, served on loopback."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]


def check(page, origin):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(origin + "/geometry-conics.html")
    page.add_style_tag(content="html {scroll-behavior: auto !important}")
    lab = page.locator("tuloma-conic-lab")
    result = lab.locator(".result")

    def press(name):
        lab.get_by_role("button", name=name, exact=True).click()

    def enter_point(*values):
        for field, value in zip("XYZ", values, strict=True):
            lab.locator(f'input[name="{field}"]').fill(value)
        press("Найти t")

    expect(result).to_contain_text("R = (3/5, 4/5)")
    lab.locator("summary").nth(2).click()
    expect(lab.locator("details").nth(2)).to_contain_text("Rust/WASM", timeout=10000)
    expect(lab.locator("details").nth(2)).to_contain_text("слева")
    lab.locator("summary").nth(3).click()
    press("Запустить Python")
    expect(lab.locator(".status")).to_contain_text("R = (3, 4, 5)", timeout=90000)
    press("Найти t по R")
    enter_point("5/13", "-12/13", "1")
    expect(result).to_contain_text("t = -2/3")
    enter_point("0", "0", "1")
    expect(lab.get_by_role("alert")).to_contain_text("не лежит")
    enter_point("-1", "0", "1")
    expect(result).to_contain_text("Касание")
    press("Парабола")
    expect(result).to_contain_text("[0 : 1 : 0]")
    press("0")
    expect(result).to_contain_text("Касание")
    press("Гипербола")
    enter_point("1", "-1", "0")
    expect(result).to_contain_text("t = -1")
    press("1")
    expect(result).to_contain_text("[1 : 1 : 0]")
    press("Запустить Python")
    expect(lab.locator(".status")).to_contain_text("точка на бесконечности", timeout=30000)
    press("Задать t")
    lab.locator(".wide").click()
    expect(result).to_contain_text("Точка конечна")
    press("Эллипс")
    press("1/2")
    expect(result).to_contain_text("R = (0, 1)")
    lab.locator('input[name="t"]').fill("1/0")
    press("Построить")
    expect(lab.get_by_role("alert")).to_contain_text("Знаменатель")
    press("1/2")
    expect(lab.locator('input[name="t"]')).to_have_value("1/2")
    slider = lab.get_by_role("slider")
    slider.press("Home")
    expect(result).to_contain_text("Касание")
    slider.press("ArrowRight")
    expect(result).to_contain_text("t = -48")
    lab.locator(".plot").click(position={"x": 210, "y": 80})
    expect(result).not_to_contain_text("t = -48")
    lab.locator("summary").nth(1).click()
    press("xy = 0")
    expect(lab.locator("details").nth(1)).to_contain_text("пересекающиеся")
    for width in (320, 390, 768, 1024, 1440):
        page.set_viewport_size({"width": width, "height": 850})
        assert page.evaluate("document.body.scrollWidth") <= width
    page.goto(origin + "/laboratory.html#conics")
    expect(lab.locator(".result")).to_contain_text("(3/5, 4/5)")
    assert not errors, errors


def main():
    handler = partial(SimpleHTTPRequestHandler, directory=ROOT / "dist")
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        origin = f"http://127.0.0.1:{server.server_port}"
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        try:
            check(browser.new_page(), origin)
            static = browser.new_page(java_script_enabled=False)
            static.goto(origin + "/geometry-conics.html")
            expect(static.locator("tuloma-conic-lab img")).to_be_visible()
        finally:
            browser.close()
            server.shutdown()
    print("Conics browser checks passed.")


if __name__ == "__main__":
    main()
