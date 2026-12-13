"""배포된 GitHub Pages URL 최종 검증 (로컬 서버 없이 라이브 URL만 사용)."""
import pathlib

from playwright.sync_api import sync_playwright

BASE = "https://miracle2617.github.io/ai-workforce-swarm/"
SHOTS = pathlib.Path(__file__).parent / "out" / "shots"
OUT = pathlib.Path(__file__).parent / "out"
SHOTS.mkdir(parents=True, exist_ok=True)
problems = []
failures = []


def check(cond, msg):
    print(("  ✓ " if cond else "  ✗ ") + msg)
    if not cond:
        failures.append(msg)


def main():
    with sync_playwright() as p:
        b = p.chromium.launch()
        c = b.new_context(viewport={"width": 1440, "height": 950}, accept_downloads=True, locale="ko-KR")
        pg = c.new_page()
        pg.on("pageerror", lambda e: problems.append(f"pageerror: {e}"))
        pg.on("console", lambda m: problems.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
        resp = pg.goto(BASE, wait_until="networkidle")
        print("[로드]", resp.status, pg.title())
        check(resp.status == 200, "HTTP 200")
        check("AI Workforce Swarm" in pg.title(), "타이틀")
        check(pg.locator("#swarm").is_visible(), "지휘실 캔버스 렌더")
        pg.screenshot(path=str(SHOTS / "live-01-command.png"))

        pg.fill("#prompt", "2027년 신사업 기획안 만들어줘. 예산 3,000만원, 3개월 안에 시범 운영. "
                           "발표자료와 실행 체크리스트, 거래처 공유용 메일 초안도.")
        pg.click("#btnRun")
        pg.wait_for_selector("#dotOutput:not([hidden])", timeout=90000)
        pg.wait_for_timeout(1600)
        score = pg.inner_text("#scoreVal")
        print("[1회차] 게이트", score)
        check(int(score) >= 90, f"게이트 {score}")
        check(len(pg.inner_text("#docPaper")) > 2000, "문서 본문 렌더")
        pg.screenshot(path=str(SHOTS / "live-02-output.png"))

        for btn, ext in [("#btnDocx", "docx"), ("#btnPptx", "pptx"), ("#btnXlsx", "xlsx"), ("#btnHtml", "html")]:
            with pg.expect_download(timeout=40000) as dl:
                pg.click(btn)
            path = OUT / f"live-export.{ext}"
            dl.value.save_as(str(path))
            check(path.stat().st_size > 5000, f"{ext} 다운로드 {path.stat().st_size:,}B")

        pg.click(".out-tab[data-tab='wb']")
        pg.wait_for_timeout(500)
        pg.screenshot(path=str(SHOTS / "live-03-workbook.png"))
        pg.click(".navbtn[data-view='gates']")
        pg.wait_for_timeout(500)
        pg.screenshot(path=str(SHOTS / "live-04-gates.png"))

        # 2회차 (학습 확인)
        pg.click(".navbtn[data-view='command']")
        pg.click("#btnRun")
        pg.wait_for_selector("#dotOutput:not([hidden])", timeout=90000)
        pg.wait_for_timeout(1600)
        score2 = pg.inner_text("#scoreVal")
        doc2 = pg.inner_text("#docPaper")
        print("[2회차] 게이트", score2, "| SHARED MEMORY", "SHARED MEMORY" in doc2)
        check("SHARED MEMORY" in doc2, "2회차 공유 메모리 반영")

        # 모바일
        m = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                          is_mobile=True, has_touch=True, locale="ko-KR")
        mp = m.new_page()
        mp.on("pageerror", lambda e: problems.append(f"mobile pageerror: {e}"))
        mp.goto(BASE, wait_until="networkidle")
        mp.wait_for_timeout(700)
        check(mp.evaluate("() => window.innerWidth") == 390, "모바일 레이아웃 폭 390")
        mp.screenshot(path=str(SHOTS / "live-05-mobile-command.png"))
        mp.fill("#prompt", "이번 분기 실적 보고서를 임원 보고용으로 정리해줘. KPI 표와 손익 요약 포함.")
        mp.click("#btnRun")
        mp.wait_for_selector("#dotOutput:not([hidden])", timeout=90000)
        mp.wait_for_timeout(1500)
        mp.screenshot(path=str(SHOTS / "live-06-mobile-output.png"))
        mp.click(".navbtn[data-view='memory']")
        mp.wait_for_timeout(500)
        mp.screenshot(path=str(SHOTS / "live-07-mobile-memory.png"))

        print("\n콘솔/페이지 오류:", len(problems))
        for x in problems[:10]:
            print(" -", x)
        print("실패:", len(failures))
        for f in failures:
            print(" -", f)
        b.close()


if __name__ == "__main__":
    main()
