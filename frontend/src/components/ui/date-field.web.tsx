// [2026-11-30] 날짜 입력(웹): 브라우저 기본 달력(<input type="date">). 휴대폰 브라우저에서도 기본 날짜 선택기가 열린다.
import { createElement } from 'react';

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
    style: {
      height: 44, minWidth: 0, width: '100%', boxSizing: 'border-box', padding: '0 12px', borderRadius: 10,
      border: '1px solid rgba(184,174,255,0.35)', background: 'rgba(255,255,255,0.05)', color: '#EEF0FA',
      fontSize: 15, fontFamily: 'inherit', colorScheme: 'dark', outline: 'none',
    },
  });
}
