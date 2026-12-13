"""AI Workforce Swarm — 로컬 스모크 테스트 (Playwright, Chromium headless).

확인 항목
1) 콘솔 오류(pageerror/console.error) 0건
2) 1회차 실행 완료 → 게이트 점수 존재, 산출물 렌더
3) DOCX/PPTX/XLSX/MD/HTML 실제 다운로드
4) 2회차 실행에서 공유 메모리 인출·반영(문서에 SHARED MEMORY 블록)
5) 데스크톱(1440) / 모바일(390) 스크린샷
"""
import json
import pathlib
import sys
import time
import functools
import http.server
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
BASE = "http://127.0.0.1:8811/"


def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 8811), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd
OUT = pathlib.Path(__file__).parent / "out"
OUT.mkdir(exist_ok=True)
SHOTS = OUT / "shots"
SHOTS.mkdir(exist_ok=True)

errors = []


def main():
    httpd = serve()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 950}, accept_downloads=True,
                                  device_scale_factor=1, locale="ko-KR")
        page = ctx.new_page()
        page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") else None)
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))

        page.goto(BASE, wait_until="networkidle")
        page.wait_for_timeout(700)
        page.screenshot(path=str(SHOTS / "01-desktop-command.png"), full_page=False)

        # 실행
        page.fill("#prompt", "2027년 신사업 기획안 만들어줘. 예산 3,000만원, 3개월 안에 시범 운영. "
                             "발표자료와 실행 체크리스트, 거래처 공유용 메일 초안도.")
        page.click("#btnRun")
        page.wait_for_selector("#dotOutput:not([hidden])", timeout=90000)
        page.wait_for_timeout(1200)
        page.screenshot(path=str(SHOTS / "02-desktop-output.png"), full_page=False)

        score1 = page.inner_text("#scoreVal")
        mem1 = page.inner_text("#memCount")
        doc_text = page.inner_text("#docPaper")
        print("1회차 게이트:", score1, "| 기억:", mem1, "| 문서 길이:", len(doc_text))

        # 각 탭
        page.click(".out-tab[data-tab='wb']")
        page.wait_for_timeout(400)
        page.screenshot(path=str(SHOTS / "03-desktop-workbook.png"))
        page.click(".out-tab[data-tab='deck']")
        page.wait_for_timeout(400)
        page.screenshot(path=str(SHOTS / "04-desktop-deck.png"))
        page.click(".out-tab[data-tab='doc']")
        page.wait_for_timeout(300)

        # 다운로드
        files = {}
        for btn, ext in [("#btnDocx", "docx"), ("#btnPptx", "pptx"), ("#btnXlsx", "xlsx"),
                         ("#btnMd", "md"), ("#btnHtml", "html")]:
            with page.expect_download(timeout=30000) as dl:
                page.click(btn)
            d = dl.value
            path = OUT / f"export.{ext}"
            d.save_as(str(path))
            files[ext] = path.stat().st_size
        print("다운로드 바이트:", json.dumps(files, ensure_ascii=False))

        # 게이트 / 메모리 화면
        page.click(".navbtn[data-view='gates']")
        page.wait_for_timeout(400)
        page.screenshot(path=str(SHOTS / "05-desktop-gates.png"), full_page=True)
        page.click(".navbtn[data-view='memory']")
        page.wait_for_timeout(400)
        page.screenshot(path=str(SHOTS / "06-desktop-memory.png"), full_page=True)

        # 2회차
        page.click(".navbtn[data-view='command']")
        page.click("#btnRun")
        page.wait_for_selector("#dotOutput:not([hidden])", timeout=90000)
        page.wait_for_timeout(1400)
        score2 = page.inner_text("#scoreVal")
        mem2 = page.inner_text("#memCount")
        doc2 = page.inner_text("#docPaper")
        print("2회차 게이트:", score2, "| 기억:", mem2,
              "| SHARED MEMORY 블록:", "SHARED MEMORY" in doc2,
              "| 완료 기준 열:", "완료 기준" in doc2)
        page.screenshot(path=str(SHOTS / "07-desktop-run2.png"))

        # 기록 화면
        page.click(".navbtn[data-view='runs']")
        page.wait_for_timeout(300)
        page.screenshot(path=str(SHOTS / "08-desktop-runs.png"))

        # 모바일
        m = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                is_mobile=True, has_touch=True, accept_downloads=True, locale="ko-KR")
        mp = m.new_page()
        mp.on("pageerror", lambda e: errors.append(f"mobile pageerror: {e}"))
        mp.goto(BASE, wait_until="networkidle")
        mp.wait_for_timeout(800)
        mp.screenshot(path=str(SHOTS / "09-mobile-command.png"))
        mp.click(".navbtn[data-view='memory']")
        mp.wait_for_timeout(500)
        mp.screenshot(path=str(SHOTS / "10-mobile-memory.png"))
        mp.click(".navbtn[data-view='command']")
        mp.wait_for_timeout(300)
        # 모바일에서 실행
        mp.fill("#prompt", "이번 분기 실적 보고서를 임원 보고용으로 정리해줘. KPI 표와 손익 요약 포함.")
        mp.click("#btnRun")
        mp.wait_for_selector("#dotOutput:not([hidden])", timeout=90000)
        mp.wait_for_timeout(1200)
        mp.screenshot(path=str(SHOTS / "11-mobile-output.png"), full_page=False)
        mp.click(".navbtn[data-view='command']")
        mp.wait_for_timeout(300)
        mp.screenshot(path=str(SHOTS / "12-mobile-runlog.png"))

        print("\n콘솔/페이지 오류:", len(errors))
        for e in errors[:20]:
            print(" -", e)
        browser.close()


if __name__ == "__main__":
    main()
