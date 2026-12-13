"""시각 점검용 캡처: 문서 전체, 다크 테마, 모바일 산출물."""
import functools
import http.server
import pathlib
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = pathlib.Path(__file__).parent / "out" / "shots"
SHOTS.mkdir(parents=True, exist_ok=True)
BASE = "http://127.0.0.1:8821/"


def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 8821), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()


def main():
    serve()
    with sync_playwright() as p:
        b = p.chromium.launch()
        c = b.new_context(viewport={"width": 1440, "height": 950}, accept_downloads=True, locale="ko-KR")
        pg = c.new_page()
        pg.goto(BASE, wait_until="networkidle")
        pg.fill("#prompt", "2027년 신사업 기획안 만들어줘. 예산 3,000만원, 3개월 안에 시범 운영. "
                           "발표자료와 실행 체크리스트, 거래처 공유용 메일 초안도.")
        pg.click("#btnRun")
        pg.wait_for_selector("#dotOutput:not([hidden])", timeout=90000)
        pg.wait_for_timeout(1500)
        pg.evaluate('''() => {
          document.querySelector('.app').style.height = 'auto';
          document.querySelector('.app').style.gridTemplateRows = '62px auto';
          document.querySelector('#view-output').style.height = 'auto';
          document.querySelector('.out-body').style.overflow = 'visible';
          document.documentElement.style.height = 'auto';
          document.body.style.height = 'auto';
          document.body.style.overflow = 'visible';
        }''')
        pg.wait_for_timeout(300)
        pg.screenshot(path=str(SHOTS / "20-doc-full.png"), full_page=True)

        # 다크 테마
        pg.click("#btnTheme")
        pg.wait_for_timeout(400)
        pg.screenshot(path=str(SHOTS / "21-dark-doc.png"))
        pg.click(".navbtn[data-view='command']")
        pg.wait_for_timeout(400)
        pg.screenshot(path=str(SHOTS / "22-dark-command.png"))
        pg.click(".navbtn[data-view='gates']")
        pg.wait_for_timeout(400)
        pg.screenshot(path=str(SHOTS / "23-dark-gates.png"))

        # 모바일 산출물
        m = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                          is_mobile=True, has_touch=True, locale="ko-KR")
        mp = m.new_page()
        mp.goto(BASE, wait_until="networkidle")
        mp.fill("#prompt", "이번 분기 실적 보고서를 임원 보고용으로 정리해줘. KPI 표와 손익 요약 포함.")
        mp.click("#btnRun")
        mp.wait_for_selector("#dotOutput:not([hidden])", timeout=90000)
        mp.wait_for_timeout(1500)
        mp.screenshot(path=str(SHOTS / "24-mobile-output.png"))
        mp.locator("#docPaper").screenshot(path=str(SHOTS / "25-mobile-output-full.png"))
        mp.click(".navbtn[data-view='gates']")
        mp.wait_for_timeout(500)
        mp.screenshot(path=str(SHOTS / "26-mobile-gates.png"))
        mp.click(".navbtn[data-view='command']")
        mp.wait_for_timeout(400)
        mp.screenshot(path=str(SHOTS / "27-mobile-command-after.png"))
        b.close()


if __name__ == "__main__":
    main()
