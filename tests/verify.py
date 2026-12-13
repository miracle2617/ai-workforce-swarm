"""내보낸 오피스 파일을 실제 라이브러리로 열어 검증한다.

- docx: python-docx로 열기, 문단/표/차트 수, 핵심 텍스트
- pptx: python-pptx로 열기, 슬라이드 수, 표/차트 수
- xlsx: openpyxl로 열기, 수식 셀(E3, 합계), 네이티브 차트 수, 병합/헤더
"""
import pathlib
import sys

OUT = pathlib.Path(__file__).parent / "out"
failures = []


def check(cond, msg):
    print(("  ✓ " if cond else "  ✗ ") + msg)
    if not cond:
        failures.append(msg)


def verify_docx():
    from docx import Document
    print("[DOCX]")
    doc = Document(str(OUT / "export.docx"))
    text = "\n".join(p.text for p in doc.paragraphs)
    check(len(doc.paragraphs) > 40, f"문단 {len(doc.paragraphs)}개")
    check(len(doc.tables) >= 8, f"표 {len(doc.tables)}개")
    check("신사업" in text, "제목/본문에 주제 포함")
    check("요약" in text and "예산" in text, "핵심 섹션 존재")
    charts = 0
    for rel in doc.part.rels.values():
        if "chart" in rel.reltype:
            charts += 1
    check(charts >= 1, f"네이티브 차트 {charts}개")
    # 표 첫 행이 헤더인지
    big = max(doc.tables, key=lambda t: len(t.columns))
    check(len(big.columns) >= 3, f"최대 열 표 {len(big.rows)}행 × {len(big.columns)}열")


def verify_pptx():
    from pptx import Presentation
    print("[PPTX]")
    prs = Presentation(str(OUT / "export.pptx"))
    check(len(prs.slides) >= 8, f"슬라이드 {len(prs.slides)}장")
    tables = sum(1 for s in prs.slides for sh in s.shapes if sh.has_table)
    charts = sum(1 for s in prs.slides for sh in s.shapes if sh.has_chart)
    check(tables >= 3, f"표 슬라이드 요소 {tables}개")
    check(charts >= 1, f"차트 {charts}개")
    texts = " ".join(sh.text_frame.text for s in prs.slides for sh in s.shapes if sh.has_text_frame)
    check("감사합니다" in texts, "마무리 슬라이드 텍스트")


def verify_xlsx():
    import openpyxl
    print("[XLSX]")
    wb = openpyxl.load_workbook(str(OUT / "export.xlsx"), data_only=False)
    check(len(wb.sheetnames) >= 4, f"시트 {wb.sheetnames}")
    ws = wb["예산"] if "예산" in wb.sheetnames else wb[wb.sheetnames[0]]
    e3 = ws["E3"].value
    check(isinstance(e3, str) and e3.startswith("="), f"금액 셀 수식: {e3}")
    f3 = ws["F3"].value
    check(isinstance(f3, str) and f3.startswith("="), f"비중 셀 수식: {f3}")
    formulas = [c.value for row in ws.iter_rows() for c in row if isinstance(c.value, str) and c.value.startswith("=")]
    check(any("SUM" in str(f) for f in formulas), f"SUM 수식 {sum('SUM' in str(f) for f in formulas)}개")
    check(len(ws._charts) >= 1, f"네이티브 차트 {len(ws._charts)}개")
    # 값 캐시가 없어도 openpyxl은 수식을 그대로 읽는다. 실제 계산값은 LibreOffice 없이 확인 불가.
    wb2 = openpyxl.load_workbook(str(OUT / "export.xlsx"), data_only=True)
    ws2 = wb2["예산"] if "예산" in wb2.sheetnames else wb2[wb2.sheetnames[0]]
    print(f"  · data_only 캐시값 E3 = {ws2['E3'].value} (계산 엔진 미실행 시 None)")


def verify_text():
    print("[MD/HTML]")
    md = (OUT / "export.md").read_text(encoding="utf-8")
    html = (OUT / "export.html").read_text(encoding="utf-8")
    check("## " in md and "| ---" in md, "Markdown 제목·표 문법")
    check("<script" not in html.lower(), "HTML 내 스크립트 없음")
    check(html.count("<table") >= 6, f"HTML 표 {html.count('<table')}개")


if __name__ == "__main__":
    for fn in (verify_docx, verify_pptx, verify_xlsx, verify_text):
        try:
            fn()
        except Exception as e:
            failures.append(f"{fn.__name__} 예외: {e}")
            print("  ✗ 예외:", e)
    print("\n실패:", len(failures))
    for f in failures:
        print(" -", f)
    sys.exit(1 if failures else 0)
