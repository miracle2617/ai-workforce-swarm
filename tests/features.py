"""기능 검증: 첨부 파싱(CSV/XLSX/DOCX), XSS 이스케이프, 메모리 내보내기/가져오기, Live 폴백."""
import functools
import http.server
import json
import pathlib
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(__file__).parent / "out"
FIX = pathlib.Path(__file__).parent / "fixtures"
FIX.mkdir(exist_ok=True)
errors = []
ok = []


def check(cond, msg):
    (ok if cond else errors).append(msg)
    print(("  ✓ " if cond else "  ✗ ") + msg)


def make_fixtures():
    import csv
    p = FIX / "sales.csv"
    with p.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["월", "매출", "건수", "지역"])
        for i, (m, s, c, r) in enumerate([("2026-07", 12000000, 42, "수도권"), ("2026-08", 15300000, 51, "수도권"),
                                          ("2026-09", 9800000, 33, "영남"), ("2026-10", 18400000, 62, "수도권"),
                                          ("2026-11", 21100000, 70, "호남")]):
            w.writerow([m, s, c, r])

    from openpyxl import Workbook
    wb = Workbook()
    ws = wb.active
    ws.title = "재고"
    ws.append(["품목", "수량", "단가"])
    for row in [("A형", 120, 35000), ("B형", 80, 42000), ("C형", 15, 128000)]:
        ws.append(row)
    wb.save(FIX / "stock.xlsx")

    from docx import Document
    d = Document()
    d.add_heading("기존 기획 메모", 1)
    d.add_paragraph("작년 파일럿에서 전환율은 8%였고, 재구매율은 21%로 집계되었다.")
    d.add_paragraph("예산 집행률은 87%였으며 잔여 예산은 다음 분기로 이월했다.")
    d.save(FIX / "memo.docx")


def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 8831), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()


def main():
    make_fixtures()
    serve()
    with sync_playwright() as p:
        b = p.chromium.launch()
        c = b.new_context(viewport={"width": 1440, "height": 950}, accept_downloads=True, locale="ko-KR")
        pg = c.new_page()
        pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        pg.goto("http://127.0.0.1:8831/", wait_until="networkidle")

        # 1) 첨부
        print("[첨부 파싱]")
        pg.set_input_files("#fileInput", [str(FIX / "sales.csv"), str(FIX / "stock.xlsx"), str(FIX / "memo.docx")])
        pg.wait_for_timeout(900)
        chips = pg.locator(".attach-item").count()
        check(chips == 3, f"첨부 칩 {chips}개")

        pg.fill("#prompt", "이번 분기 실적 보고서를 만들어줘. 예산 2,000만원, 3개월. KPI 표와 손익 요약 포함.")
        pg.click("#btnRun")
        pg.wait_for_selector("#dotOutput:not([hidden])", timeout=90000)
        pg.wait_for_timeout(1200)
        doc = pg.inner_text("#docPaper")
        check("첨부 데이터 집계" in doc, "문서에 첨부 집계 섹션")
        check("76,600,000" in doc, "CSV 매출 합계 76,600,000 반영")
        check("15,320,000" in doc, "평균 15,320,000 반영")
        # 워크북 첨부요약 시트
        pg.click(".out-tab[data-tab='wb']")
        pg.wait_for_timeout(400)
        wbtext = pg.inner_text("#docPaper")
        check("첨부요약" in wbtext, "워크북에 첨부요약 시트")

        # 2) XSS
        print("[XSS]")
        pg.click(".navbtn[data-view='command']")
        pg.fill("#prompt", '보고서 만들어줘 <img src=x onerror="window.__xss=1"> <script>window.__xss=2</script> 예산 1,000만원 2개월')
        pg.click("#btnRun")
        pg.wait_for_selector("#dotOutput:not([hidden])", timeout=90000)
        pg.wait_for_timeout(1000)
        xss = pg.evaluate("() => window.__xss")
        injected = pg.evaluate("() => document.querySelectorAll('#docPaper img, #docPaper script').length")
        check(xss is None, "스크립트 실행 없음")
        check(injected == 0, f"주입된 img/script {injected}개")

        # 3) 메모리 내보내기 → 초기화 → 가져오기
        print("[공유 메모리 IO]")
        pg.click(".navbtn[data-view='memory']")
        pg.wait_for_timeout(400)
        before = int(pg.inner_text("#memCount"))
        with pg.expect_download(timeout=20000) as dl:
            pg.click("#btnMemExport")
        mem_path = OUT / "memory-export.json"
        dl.value.save_as(str(mem_path))
        data = json.loads(mem_path.read_text(encoding="utf-8"))
        check(len(data.get("memories", [])) == before, f"내보낸 기억 {len(data.get('memories', []))}건 = 화면 {before}건")

        pg.once("dialog", lambda d: d.accept())
        pg.click("#btnMemReset")
        pg.wait_for_timeout(700)
        check(int(pg.inner_text("#memCount")) == 0, "초기화 후 0건")

        pg.set_input_files("#memImportFile", str(mem_path))
        pg.wait_for_timeout(900)
        check(int(pg.inner_text("#memCount")) == before, f"가져오기 후 {before}건 복원")

        # 검색
        pg.fill("#memSearch", "예산")
        pg.wait_for_timeout(300)
        shown = pg.locator(".mem-item").count()
        check(shown >= 1, f"검색 결과 {shown}건")

        # 4) Live 폴백 (가짜 키)
        print("[Live 폴백]")
        pg.click("#btnSettings")
        pg.wait_for_timeout(300)
        pg.click("#engineSeg .seg-item[data-engine='live']")
        pg.fill("#apiBase", "http://127.0.0.1:9/v1")
        pg.fill("#apiModel", "test-model")
        pg.fill("#apiKey", "sk-test-1234567890")
        pg.click("#btnSaveSettings")
        pg.wait_for_timeout(400)
        pg.click(".navbtn[data-view='command']")
        pg.fill("#prompt", "자동화 스크립트 설계해줘. 매일 엑셀 취합 후 슬랙 보고, API 연동.")
        pg.click("#btnRun")
        pg.wait_for_selector("#dotOutput:not([hidden])", timeout=120000)
        pg.wait_for_timeout(1000)
        log = pg.inner_text("#runlog")
        check("실패" in log or "WARN" in log, "Live 실패 로그 기록")
        check(len(pg.inner_text("#docPaper")) > 300, "폴백 산출물 생성")

        print("\n실패:", len(errors))
        for e in errors:
            print(" -", e)
        b.close()


if __name__ == "__main__":
    main()
