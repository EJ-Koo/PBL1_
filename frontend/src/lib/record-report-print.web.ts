// [2026-11-30] 나의 기록 분석 PDF 저장(웹). 브라우저 인쇄 → 'PDF로 저장'.
// - 화면에서 받은 같은 분석 결과로 인쇄용 HTML 을 만든다(통계 재계산 없음, 서버 호출 없음).
// - 한국어는 기기 글꼴로 그려 깨지지 않고, 글자는 그대로 텍스트라 PDF 에서 검색·복사된다.
// - 컴퓨터: 보이지 않는 iframe 으로 인쇄 창을 바로 연다. 파일 이름 = 문서 제목(오늘의별일_기록분석_시작_종료).
// - 휴대폰: 인쇄 창 자동 열기가 불안정해 보고서를 새 창으로 열고 위쪽 'PDF로 저장 / 인쇄' 버튼을 보여준다.
import { Asset } from 'expo-asset';

import { reportFileName, type RecordAnalytics } from './record-analytics';
import { buildReportHtml, REPORT_TOOLBAR, type ReportOptions } from './record-report-html';

export type ExportResult = 'printing' | 'opened' | 'unsupported';

function titleFontUrl(): string | undefined {
  try {
    const uri = Asset.fromModule(require('../../assets/fonts/EliceDigitalBaeum_Bold.ttf')).uri;
    return uri ? new URL(uri, window.location.href).href : undefined;
  } catch {
    return undefined;
  }
}

function isPhoneOrTablet(): boolean {
  const ua = navigator.userAgent;
  return /Android|iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

async function fontsReady(doc: Document) {
  const ready = (doc as Document & { fonts?: FontFaceSet }).fonts?.ready;
  if (!ready) return;
  await Promise.race([ready, new Promise(resolve => setTimeout(resolve, 2500))]);
}

/** 반드시 버튼 누름 처리 안에서 바로 부른다(휴대폰 새 창은 사용자 동작 직후에만 열린다). */
export function exportRecordReport(result: RecordAnalytics, options: Omit<ReportOptions, 'titleFontUrl'>): ExportResult {
  const html = buildReportHtml(result, { ...options, titleFontUrl: titleFontUrl() });
  const name = reportFileName(result.period.start, result.period.end);

  if (isPhoneOrTablet()) {
    const win = window.open('', '_blank');
    if (win) {
      win.document.open();
      win.document.write(html.replace('<body>', `<body>${REPORT_TOOLBAR}`));
      win.document.close();
      win.document.title = name;
      return 'opened';
    }
    // 새 창이 막혔으면 아래 iframe 인쇄로 이어간다.
  }

  document.querySelectorAll('iframe[data-record-report]').forEach(frame => frame.remove());
  const frame = document.createElement('iframe');
  frame.setAttribute('data-record-report', '');
  frame.setAttribute('aria-hidden', 'true');
  frame.title = name;
  Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '210mm', height: '297mm', border: '0', opacity: '0', pointerEvents: 'none', zIndex: '-1' });
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(html);
  doc.close();

  const previousTitle = document.title;
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.title = previousTitle;
    frame.remove();
  };
  void fontsReady(doc).then(() => {
    const win = frame.contentWindow;
    if (!win) return cleanup();
    document.title = name; // 일부 브라우저는 바깥 문서 제목을 파일 이름으로 쓴다
    win.addEventListener('afterprint', () => setTimeout(cleanup, 300));
    win.focus();
    win.print();
    setTimeout(cleanup, 120_000); // afterprint 가 오지 않는 브라우저 대비
  });
  return 'printing';
}
