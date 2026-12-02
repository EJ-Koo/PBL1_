// [2026-11-30] 날짜 입력(웹): 브라우저 기본 달력(<input type="date">). 휴대폰 브라우저에서도 기본 날짜 선택기가 열린다.
import { createElement } from 'react';

import { WebFonts } from '@/constants/ui-design';

type Props = { value: string; min?: string; max?: string; label: string; onChange: (value: string) => void; testID?: string };

export function DateField({ value, min, max, label, onChange, testID }: Props) {
  return createElement('input', {
    type: 'date',
    value,
    min,
    max,
    'aria-label': label,
    'data-testid': testID,
    onChange: (event: { target: { value: string } }) => onChange(event.target.value),
    // [2026-12-02] 모노톤 HUD: 각진 칸, 어두운 바탕, 얇은 회색 테두리. 키보드 초점 표시는 브라우저 기본을 그대로 둔다.
    style: {
      height: 44, minWidth: 0, width: '100%', boxSizing: 'border-box', padding: '0 12px', borderRadius: 0,
      border: '1px solid #606168', background: '#292A2E', color: '#F2F2F2',
      fontSize: 15, fontFamily: WebFonts.regular, colorScheme: 'dark',
    },
  });
}
