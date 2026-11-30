// [2026-11-30] 나의 기록 분석 PDF 저장 — 앱(iOS·Android) 버전.
// 앱에는 PDF 인쇄 모듈(expo-print)이 없어 웹 브라우저에서만 저장할 수 있다고 안내한다(새 네이티브 모듈을 추가하지 않음).
import type { RecordAnalytics } from './record-analytics';
import type { ReportOptions } from './record-report-html';

export type ExportResult = 'printing' | 'opened' | 'unsupported';

export function exportRecordReport(_result: RecordAnalytics, _options: Omit<ReportOptions, 'titleFontUrl'>): ExportResult {
  return 'unsupported';
}
