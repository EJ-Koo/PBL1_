import { UIThemePressable, UIThemeView } from '@/components/ui-themed';
import { CoinIcon } from '@/components/coin-icon';
import { ScrollView } from '@/components/app-scroll-view';
import { Text, TextInput } from '@/components/app-text';
// [ADDED 2026-11-07] 관리자 화면: 상점 아이템 · 사용자 코인 · 설정값.
// 저장하면 서버(Supabase)에 바로 반영되고, 앱은 다음에 상점을 열 때 새 값을 받는다.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch } from 'react-native';

import { confirmChoice, showNotice } from '@/lib/notice';
import { CURSOR_STYLES, STARDUST, STARTER_CURSOR_ID, cursorEffect, type CursorStyle } from '@/lib/cursor-items';
import {
  apiAdminAdjustCoins,
  apiAdminCoinLogs,
  apiAdminCreateItem,
  apiAdminListConfig,
  apiAdminListItems,
  apiAdminListWallets,
  apiAdminResetWallet,
  apiAdminSetConfig,
  apiAdminUpdateItem,
  type AdminConfigEntry,
  type AdminItem,
  type AdminWallet,
  type CoinLog,
} from '@/lib/shop-api';

const errText = (err: unknown) => (err instanceof Error ? err.message : '요청에 실패했습니다.');

function useLoader<T>(load: () => Promise<T>, initial: T) {
  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(false);
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await load());
    } catch (err) {
      showNotice('불러오기 실패', errText(err));
    } finally {
      setLoading(false);
    }
  }, [load]);
  // 처음 열 때: 응답이 온 뒤에만 상태를 바꾼다.
  useEffect(() => {
    let alive = true;
    load()
      .then((value) => alive && setData(value))
      .catch((err) => alive && showNotice('불러오기 실패', errText(err)));
    return () => {
      alive = false;
    };
  }, [load]);
  return { data, setData, loading, reload };
}

function Field({
  label,
  value,
  onChange,
  numeric,
  multiline,
  maxLength,
  testID,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  numeric?: boolean;
  multiline?: boolean;
  maxLength?: number;
  testID?: string;
}) {
  return (
    <UIThemeView style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        testID={testID}
        style={[styles.input, multiline && styles.inputMulti]}
        value={value}
        onChangeText={onChange}
        keyboardType={numeric ? 'numeric' : 'default'}
        multiline={multiline}
        maxLength={maxLength}
        accessibilityLabel={label}
        autoCapitalize="none"
        placeholderTextColor="#666"
      />
    </UIThemeView>
  );
}

function Button({ label, onPress, kind = 'primary', disabled, testID }: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'ghost' | 'danger';
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <UIThemePressable
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, kind === 'ghost' && styles.buttonGhost, kind === 'danger' && styles.buttonDanger, disabled && styles.buttonDisabled]}>
      <Text style={[styles.buttonText, kind !== 'primary' && styles.buttonTextAlt]}>{label}</Text>
    </UIThemePressable>
  );
}

// --- 아이템 ---------------------------------------------------------------------

type ItemForm = {
  id: string;
  name: string;
  icon: string;
  description: string;
  price: string;
  kind: 'consumable' | 'equip';
  slot: string;
  effect: string;
  cursorStyle: CursorStyle;
  cursorColor: string;
  sort_order: string;
  is_active: boolean;
};

const toForm = (i?: AdminItem): ItemForm => ({
  id: i?.id ?? '',
  name: i?.name ?? '',
  icon: i?.icon ?? '⭐',
  description: i?.description ?? '',
  price: String(i?.price ?? 0),
  kind: i?.kind ?? 'equip',
  slot: i?.slot ?? '',
  effect: JSON.stringify(i?.effect ?? {}),
  cursorStyle: cursorEffect(i?.effect ?? null)?.style ?? STARDUST.style,
  cursorColor: cursorEffect(i?.effect ?? null)?.color ?? STARDUST.color,
  sort_order: String(i?.sort_order ?? 0),
  is_active: i?.is_active ?? true,
});

/** 폼 → 서버로 보낼 값. 숫자·JSON 이 잘못되면 오류 문장을 돌려준다. */
function fromForm(f: ItemForm): { ok: true; value: Partial<AdminItem> } | { ok: false; error: string } {
  if (f.description.length > 200) return { ok: false, error: '아이템 설명은 200자 이내로 입력해주세요.' };
  const price = Number(f.price);
  const sort = Number(f.sort_order);
  if (!Number.isInteger(price) || price < 0) return { ok: false, error: '가격은 0 이상의 정수여야 합니다.' };
  if (!Number.isInteger(sort)) return { ok: false, error: '정렬 순서는 정수여야 합니다.' };
  let effect: AdminItem['effect'];
  try {
    effect = JSON.parse(f.effect || '{}');
    if (typeof effect !== 'object' || effect === null || Array.isArray(effect)) throw new Error();
  } catch {
    return { ok: false, error: '효과(effect)는 {"type":"..."} 형태의 JSON이어야 합니다.' };
  }
  if (f.slot.trim() === 'cursor') {
    if (f.kind !== 'equip') return { ok: false, error: '커서는 장착 아이템으로 등록해주세요.' };
    const cursor = cursorEffect({ type: 'cursor', style: f.cursorStyle, color: f.cursorColor.trim() });
    if (!cursor) return { ok: false, error: '커서 색상을 #RRGGBB 형식으로 입력해주세요.' };
    effect = cursor;
  }
  if (f.kind === 'equip' && !f.slot.trim()) return { ok: false, error: '장착 아이템은 칸(slot)이 필요합니다. 예: background' };
  return {
    ok: true,
    value: {
      name: f.name.trim(),
      icon: f.icon.trim(),
      description: f.description,
      price,
      // [2026-11-12] 소모품도 칸을 보낸다(행성 효과 = planet_effect). 비우면 없음. 예전처럼 null 로 덮으면 행성 효과가 일반 소모품이 된다
      slot: f.slot.trim() || null,
      effect,
      sort_order: sort,
      is_active: f.is_active,
    },
  };
}

function ItemEditor({ initial, isNew, onSave, onCancel }: {
  initial: ItemForm;
  isNew: boolean;
  onSave: (f: ItemForm) => Promise<void>;
  onCancel: () => void;
}) {
  const [f, setF] = useState(initial);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof ItemForm) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  return (
    <UIThemeView style={styles.editor}>
      {isNew && <Field label="id (영문 소문자·숫자·_-, 나중에 못 바꿈)" value={f.id} onChange={set('id')} testID="item-id" />}
      {isNew && (
        <UIThemeView style={styles.rowWrap}>
          {(['equip', 'consumable'] as const).map((k) => (
            <Button key={k} label={k === 'equip' ? '장착 아이템' : '소모품'} kind={f.kind === k ? 'primary' : 'ghost'} onPress={() => setF((p) => ({ ...p, kind: k }))} />
          ))}
        </UIThemeView>
      )}
      <UIThemeView style={styles.rowWrap}>
        <UIThemeView style={styles.flex1}><Field label="아이콘" value={f.icon} onChange={set('icon')} /></UIThemeView>
        <UIThemeView style={styles.flex3}><Field label="이름" value={f.name} onChange={set('name')} testID="item-name" /></UIThemeView>
      </UIThemeView>
      <Field label="아이템 설명 (최대 200자)" value={f.description} onChange={set('description')} multiline maxLength={200} testID="item-description" />
      <Text style={styles.help}>{f.description.length}/200자 · 줄바꿈을 사용할 수 있어요. 저장 후 상점을 다시 열면 반영됩니다.</Text>
      <UIThemeView style={styles.rowWrap}>
        <UIThemeView style={styles.flex1}><Field label="가격" value={f.price} onChange={set('price')} numeric testID="item-price" /></UIThemeView>
        <UIThemeView style={styles.flex1}><Field label="정렬 순서" value={f.sort_order} onChange={set('sort_order')} numeric /></UIThemeView>
        <UIThemeView style={styles.flex1}><Field label={f.kind === 'equip' ? '칸(slot)' : '칸(선택, 행성 효과는 planet_effect)'} value={f.slot} onChange={set('slot')} /></UIThemeView>
      </UIThemeView>
      {f.slot.trim() === 'cursor' ? <>
        <Text style={styles.fieldLabel}>커서 모양</Text>
        <UIThemeView style={styles.rowWrap}>
          {(Object.keys(CURSOR_STYLES) as CursorStyle[]).map(style =>
            <Button key={style} label={CURSOR_STYLES[style]} testID={`cursor-style-${style}`}
              kind={f.cursorStyle === style ? 'primary' : 'ghost'}
              onPress={() => setF(prev => ({ ...prev, cursorStyle: style }))} />)}
        </UIThemeView>
        {!['astronaut_blue', 'astronaut_pink', 'ufo_mint'].includes(f.cursorStyle) && <Field label="빛 색상 (#RRGGBB)" value={f.cursorColor} onChange={set('cursorColor')} testID="cursor-color" />}
      </> : <Field label='효과 JSON (예: {"type":"background","tint":"#0B2A6B","opacity":0.45})' value={f.effect} onChange={set('effect')} multiline />}
      <UIThemeView style={styles.switchRow}>
        <Text style={styles.fieldLabel}>상점에서 판매</Text>
        <Switch value={f.is_active} onValueChange={(v) => setF((p) => ({ ...p, is_active: v }))} />
      </UIThemeView>
      <UIThemeView style={styles.rowWrap}>
        <Button label="취소" kind="ghost" onPress={onCancel} />
        <Button
          testID="item-save"
          label={saving ? '저장 중…' : '저장'}
          disabled={saving}
          onPress={async () => {
            setSaving(true);
            await onSave(f);
            setSaving(false);
          }}
        />
      </UIThemeView>
    </UIThemeView>
  );
}

export function AdminItemsPanel({ token }: { token: string }) {
  const load = useCallback(() => apiAdminListItems(token), [token]);
  const { data: items, setData, loading, reload } = useLoader<AdminItem[]>(load, []);
  const [editing, setEditing] = useState<string | null>(null); // 아이템 id, 새 아이템은 '__new__'

  const save = async (f: ItemForm, isNew: boolean) => {
    const parsed = fromForm(f);
    if (!parsed.ok) {
      showNotice('입력 확인', parsed.error);
      return;
    }
    try {
      const saved = isNew
        ? await apiAdminCreateItem(token, { ...parsed.value, id: f.id.trim(), kind: f.kind })
        : await apiAdminUpdateItem(token, f.id, parsed.value);
      setData((prev) => (isNew ? [...prev, saved] : prev.map((i) => (i.id === saved.id ? saved : i))).sort((a, b) => a.sort_order - b.sort_order));
      setEditing(null);
    } catch (err) {
      showNotice('저장 실패', errText(err));
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.list}>
      <Text style={styles.help}>값을 바꾸고 저장하면 앱 상점에 바로 반영됩니다. 판매를 끄면 새로 살 수 없지만, 이미 산 사람은 계속 씁니다.</Text>
      <UIThemeView style={styles.rowWrap}>
        <Button label="+ 새 아이템" onPress={() => setEditing('__new__')} testID="item-new" />
        <Button label="+ 새 커서" onPress={() => setEditing('new:cursor')} testID="cursor-new" />
        <Button label={loading ? '불러오는 중…' : '새로고침'} kind="ghost" onPress={reload} />
      </UIThemeView>
      {editing === '__new__' && <ItemEditor initial={toForm()} isNew onSave={(f) => save(f, true)} onCancel={() => setEditing(null)} />}
      {editing === 'new:cursor' && <ItemEditor initial={{ ...toForm(), slot: 'cursor', icon: '✦' }} isNew onSave={f => save(f, true)} onCancel={() => setEditing(null)} />}
      {items.map((item) =>
        editing === item.id ? (
          <ItemEditor key={item.id} initial={toForm(item)} isNew={false} onSave={(f) => save(f, false)} onCancel={() => setEditing(null)} />
        ) : (
          <UIThemeView key={item.id} style={styles.row} testID={`admin-item-${item.id}`}>
            <Text style={styles.icon}>{item.icon}</Text>
            <UIThemeView style={styles.rowInfo}>
              <UIThemeView style={[styles.coinRow, { flexWrap: 'wrap' }]}>
                <Text style={styles.rowTitle}>{item.name} ·</Text>
                {item.id === STARTER_CURSOR_ID ? <Text style={styles.rowTitle}>기본 제공</Text> : (
                  <UIThemeView style={styles.coinRow}>
                    <CoinIcon size={15} />
                    <Text style={styles.rowTitle} accessibilityLabel={`${item.price}코인`}>{item.price}</Text>
                    {!item.is_active && <Text style={styles.rowTitle}>(판매 중지)</Text>}
                  </UIThemeView>
                )}
              </UIThemeView>
              <Text style={styles.itemDescription}>{item.description || '등록된 설명이 없습니다.'}</Text>
              <Text style={styles.rowMeta}>
                {item.id} · {item.kind === 'equip' ? `장착(${item.slot})` : item.slot ? `소모품(${item.slot})` : '소모품'} · {JSON.stringify(item.effect)}
              </Text>
            </UIThemeView>
            {item.id !== STARTER_CURSOR_ID && <Button label="수정" kind="ghost" onPress={() => setEditing(item.id)} testID={`item-edit-${item.id}`} />}
          </UIThemeView>
        )
      )}
    </ScrollView>
  );
}

// --- 사용자 코인 ------------------------------------------------------------------

function WalletRow({ token, wallet, onChanged }: { token: string; wallet: AdminWallet; onChanged: (coins: number) => void }) {
  const [open, setOpen] = useState(false);
  const [delta, setDelta] = useState('100');
  const [memo, setMemo] = useState('');
  const [logs, setLogs] = useState<CoinLog[] | null>(null);
  const [busy, setBusy] = useState(false);

  const loadLogs = async () => {
    try {
      setLogs(await apiAdminCoinLogs(token, wallet.user_id));
    } catch (err) {
      showNotice('기록 불러오기 실패', errText(err));
    }
  };

  const apply = async (sign: 1 | -1) => {
    const n = Number(delta);
    if (!Number.isInteger(n) || n <= 0) {
      showNotice('입력 확인', '1 이상의 정수를 입력하세요.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiAdminAdjustCoins(token, wallet.user_id, sign * n, memo.trim());
      onChanged(res.coins ?? 0);
      await loadLogs();
    } catch (err) {
      showNotice('변경 실패', errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <UIThemeView style={styles.card} testID={`wallet-${wallet.user_id}`}>
      <UIThemePressable
        style={styles.rowInline}
        onPress={() => {
          setOpen((v) => !v);
          if (!open && logs === null) loadLogs();
        }}>
        <UIThemeView style={styles.rowInfo}>
          <Text style={styles.rowTitle}>{wallet.nickname ?? wallet.email ?? wallet.user_id}</Text>
          <Text style={styles.rowMeta}>{wallet.email}</Text>
        </UIThemeView>
        <UIThemeView style={styles.coinRow}>
          <CoinIcon size={16} />
          <Text style={styles.coins} accessibilityLabel={`보유 코인 ${wallet.coins ?? '아직 없음'}`}>{wallet.coins ?? '아직 없음'}</Text>
        </UIThemeView>
      </UIThemePressable>
      {open && (
        <UIThemeView style={styles.editor}>
          <UIThemeView style={styles.rowWrap}>
            <UIThemeView style={styles.flex1}><Field label="코인" value={delta} onChange={setDelta} numeric testID="coin-delta" /></UIThemeView>
            <UIThemeView style={styles.flex2}><Field label="메모 (선택)" value={memo} onChange={setMemo} /></UIThemeView>
          </UIThemeView>
          <UIThemeView style={styles.rowWrap}>
            <Button label="+ 지급" disabled={busy} onPress={() => apply(1)} testID="coin-add" />
            <Button label="- 차감" kind="danger" disabled={busy} onPress={() => apply(-1)} />
            <Button
              testID="wallet-reset"
              label="↺ 초기화"
              kind="ghost"
              disabled={busy}
              onPress={() =>
                confirmChoice(
                  '초기화 (테스트용)',
                  '이 사용자의 코인을 시작 코인으로 되돌리고, 산 아이템과 코인 기록을 모두 지웁니다.',
                  '초기화',
                  async () => {
                    setBusy(true);
                    try {
                      const res = await apiAdminResetWallet(token, wallet.user_id);
                      onChanged(res.coins ?? 0);
                      await loadLogs();
                    } catch (err) {
                      showNotice('초기화 실패', errText(err));
                    } finally {
                      setBusy(false);
                    }
                  }
                )
              }
            />
          </UIThemeView>
          <Text style={styles.fieldLabel}>최근 기록</Text>
          {logs === null ? (
            <ActivityIndicator color="#fff" />
          ) : logs.length === 0 ? (
            <Text style={styles.rowMeta}>기록 없음</Text>
          ) : (
            logs.slice(0, 20).map((l, idx) => (
              <Text key={idx} style={styles.rowMeta}>
                {new Date(l.created_at).toLocaleString()} · {l.delta > 0 ? '+' : ''}{l.delta} → {l.balance} · {l.reason}{l.ref ? ` (${l.ref})` : ''}
              </Text>
            ))
          )}
        </UIThemeView>
      )}
    </UIThemeView>
  );
}

export function AdminWalletsPanel({ token }: { token: string }) {
  const load = useCallback(() => apiAdminListWallets(token), [token]);
  const { data: wallets, setData, loading, reload } = useLoader<AdminWallet[]>(load, []);
  return (
    <ScrollView contentContainerStyle={styles.list}>
      <Text style={styles.help}>사용자를 누르면 코인을 지급·차감하고 기록을 볼 수 있습니다. ‘아직 없음’은 앱에서 코인을 한 번도 불러오지 않은 사용자입니다(지급하면 시작 코인 + 지급액).</Text>
      <Button label={loading ? '불러오는 중…' : '새로고침'} kind="ghost" onPress={reload} />
      {wallets.map((w) => (
        <WalletRow
          key={w.user_id}
          token={token}
          wallet={w}
          onChanged={(coins) => setData((prev) => prev.map((x) => (x.user_id === w.user_id ? { ...x, coins } : x)))}
        />
      ))}
    </ScrollView>
  );
}

// --- 설정값 ---------------------------------------------------------------------

function ConfigRow({ token, entry, onSaved }: { token: string; entry: AdminConfigEntry; onSaved: (e: AdminConfigEntry) => void }) {
  const [value, setValue] = useState(String(entry.value ?? ''));
  const [busy, setBusy] = useState(false);

  const save = async (next: unknown) => {
    setBusy(true);
    try {
      onSaved(await apiAdminSetConfig(token, entry.key, next));
    } catch (err) {
      showNotice('저장 실패', errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <UIThemeView style={styles.card} testID={`config-row-${entry.key}`}>
      <Text style={styles.rowTitle}>{entry.key}</Text>
      <Text style={styles.rowMeta}>{entry.description}</Text>
      {entry.kind === 'bool' ? (
        // [ADDED 2026-11-09] 켜기/끄기 설정은 스위치로 바로 저장
        <UIThemeView style={styles.switchRow}>
          <Text style={styles.rowMeta}>{entry.value ? '켜짐' : '꺼짐'}</Text>
          <Switch
            testID={`config-switch-${entry.key}`}
            value={Boolean(entry.value)}
            disabled={busy}
            onValueChange={(v) => save(v)}
          />
        </UIThemeView>
      ) : (
        <>
          <Text style={styles.rowMeta}>현재 값: {JSON.stringify(entry.value)}</Text>
          <UIThemeView style={styles.rowWrap}>
            <UIThemeView style={styles.flex1}><Field label="새 값" value={value} onChange={setValue} numeric testID={`config-${entry.key}`} /></UIThemeView>
            <Button
              testID={`config-save-${entry.key}`}
              label={busy ? '저장 중…' : '저장'}
              disabled={busy}
              // 숫자가 아니면 문자열 그대로 보내 서버가 거부하게 한다.
              onPress={() => save(value.trim() !== '' && !Number.isNaN(Number(value)) ? Number(value) : value)}
            />
          </UIThemeView>
        </>
      )}
    </UIThemeView>
  );
}

export function AdminConfigPanel({ token }: { token: string }) {
  const load = useCallback(() => apiAdminListConfig(token), [token]);
  const { data, setData } = useLoader<AdminConfigEntry[]>(load, []);
  return (
    <ScrollView contentContainerStyle={styles.list}>
      <Text style={styles.help}>바꾼 값은 저장 즉시 적용됩니다. 시작 코인은 이미 지갑이 있는 사용자에게는 영향이 없습니다.</Text>
      {data.map((e) => (
        <ConfigRow key={e.key} token={token} entry={e} onSaved={(n) => setData((prev) => prev.map((x) => (x.key === n.key ? n : x)))} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: 32, gap: 10 },
  help: { color: '#9C9CC0', fontSize: 12, lineHeight: 18 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#14142A',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#2A2A45',
    padding: 12,
    gap: 10,
  },
  coinRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rowInline: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  card: { backgroundColor: '#14142A', borderRadius: 10, borderWidth: 1, borderColor: '#2A2A45', padding: 12, gap: 6 },
  rowInfo: { flex: 1, gap: 3 },
  rowTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  itemDescription: { color: '#D4D4E5', fontSize: 13, lineHeight: 20, marginVertical: 6 },
  rowMeta: { color: '#9C9CC0', fontSize: 12, lineHeight: 18 },
  icon: { fontSize: 26 },
  coins: { color: '#FED240', fontSize: 15, fontWeight: '700' },
  editor: { backgroundColor: '#1B1B36', borderRadius: 10, padding: 12, gap: 8, borderWidth: 1, borderColor: '#7C6CF6' },
  field: { gap: 4 },
  fieldLabel: { color: '#9C9CC0', fontSize: 12 },
  input: { backgroundColor: '#0B0B1A', color: '#fff', borderRadius: 8, borderWidth: 1, borderColor: '#2A2A45', paddingHorizontal: 10, paddingVertical: 8, fontSize: 14 },
  inputMulti: { minHeight: 60, textAlignVertical: 'top' },
  rowWrap: { flexDirection: 'row', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  flex1: { flex: 1, minWidth: 70 },
  flex2: { flex: 2, minWidth: 120 },
  flex3: { flex: 3, minWidth: 120 },
  button: { backgroundColor: '#7C6CF6', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 9 },
  buttonGhost: { backgroundColor: '#2A2A45' },
  buttonDanger: { backgroundColor: '#3A1F2E' },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  buttonTextAlt: { color: '#E0E0F0' },
});
