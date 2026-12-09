import { playUiEffect } from '@/lib/audio-settings';
// [NEW FILE 2026-11-05] 일기 작성·수정 화면.
// 외관은 fffju의 DiaryWriteScreen(사진 최대 5장, 비공개/그룹 선택)을 그대로 쓰고,
// 저장은 서버(useDiary의 addEntry/updateEntry)로 한다. 기기 저장(useJournal)은 쓰지 않는다.
//  - 새 일기: 홈 화면의 왼쪽(일기) 탭
//  - 수정: 행성 상세의 "수정" → /write?id=... (작성한 날에만)
import { useEffect, useRef, useState } from 'react';
import { authSession } from '@/lib/auth-session';
import { availableDiaryGroups } from '@/lib/diary-write-preferences';
import { readDiaryWritePreferences, saveDiaryWritePreferences } from '@/lib/diary-write-preferences-storage';

import { DiaryWriteScreen } from '@/components/ui/diary-write-screen';
import { showMessage } from '@/lib/feedback';
import { MAX_PHOTOS } from '@/lib/journal';
import { pickPhotos, recoverPendingPhotos } from '@/lib/photos';
import { DIARY_TOPICS, SHOW_TOPIC_PICKER, type DiaryTopic } from '@/lib/special-planet';
import { useDiary, type DiaryPhoto, type Visibility } from '@/store/diary-context';

type Props = {
  // 있으면 그 일기를 수정, 없으면 새 일기
  editId?: string;
  onBack: () => void;
  onSaved: (createdEntryId?: string) => void;
};

function dateLabelOf(timestamp: number) {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const weekday = date.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
  return `${date.getFullYear()}. ${month}. ${day}. ${weekday}`;
}

export function DiaryComposer(props: Props) {
  useDiary(); // Subscribe to account changes, including logout/login on the same route.
  const owner = authSession.getSnapshot().session?.user_id ?? 'signed-out';
  // Never reuse another account's draft, checkbox or pending restoration.
  return <OwnedDiaryComposer key={`${owner}:${props.editId ?? 'new'}`} {...props} />;
}

function OwnedDiaryComposer({ editId, onBack, onSaved }: Props) {
  const { addEntry, updateEntry, getEntry, groups, dataLoading } = useDiary();
  const editing = editId ? getEntry(editId) : undefined;

  const [text, setText] = useState(editing?.text ?? '');
  const [photos, setPhotos] = useState<DiaryPhoto[]>(editing?.photos ?? []);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  // 오늘의 주제는 선택 사항(안 골라도 저장). [2026-11-13] 일기에 저장해 별자리에 쓰고, 수정할 때도 바꿀 수 있다.
  const [topic, setTopic] = useState<DiaryTopic | null>(editing?.topic ?? 'other');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const busy = useRef(false);
  const owner = authSession.getSnapshot().session?.user_id;
  const [remember, setRemember] = useState(false);
  const preferenceWrite = useRef(0);
  const [preferencesReady, setPreferencesReady] = useState(!!editId);
  useEffect(() => {
    if (editId || !owner) return;
    let active = true;
    readDiaryWritePreferences(owner).then(saved => {
      if (!active) return;
      setRemember(saved.enabled);
      setTopic(saved.enabled ? saved.topic : 'other');
      setGroupIds(saved.enabled ? saved.groupIds : []);
    }).catch(() => {
      if (active) showMessage('선택 기억하기', '이전 선택을 불러오지 못했어요. 비공개·기타로 시작해요.');
    }).finally(() => { if (active) setPreferencesReady(true); });
    return () => { active = false; };
  }, [owner, editId]);
  const toggleRemember = () => {
    if (!owner || !preferencesReady || saving) return;
    const enabled = !remember;
    const ticket = ++preferenceWrite.current, revision = authSession.getRevision();
    setRemember(enabled);
    void saveDiaryWritePreferences(owner, {
      enabled, topic: enabled ? topic ?? 'other' : 'other',
      groupIds: enabled ? availableDiaryGroups(groupIds, groups.map(group => group.id)) : [],
    }).catch(() => {
      if (ticket === preferenceWrite.current && revision === authSession.getRevision()) {
        setRemember(!enabled);
        showMessage('선택 기억하기', '설정을 저장하지 못했어요. 다시 선택해주세요.');
      }
    });
  };

  // 안드로이드는 사진 선택창이 열린 사이 앱이 다시 만들어질 수 있어서, 고르던 사진을 복구한다 (fffju 동작 유지).
  useEffect(() => {
    recoverPendingPhotos(MAX_PHOTOS)
      .then((recovered) => {
        if (recovered.length) setPhotos((prev) => [...prev, ...recovered].slice(0, MAX_PHOTOS));
      })
      .catch(() => {});
  }, []);

  const addPhotos = async () => {
    if (busy.current || photos.length >= MAX_PHOTOS) return;
    busy.current = true;
    setPhotoBusy(true);
    try {
      const picked = await pickPhotos(MAX_PHOTOS - photos.length);
      if (picked.length) setPhotos((prev) => [...prev, ...picked].slice(0, MAX_PHOTOS));
    } catch (cause) {
      showMessage('확인해주세요', cause instanceof Error ? cause.message : '다시 시도해주세요.');
    } finally {
      busy.current = false;
      setPhotoBusy(false);
    }
  };

  const submit = async () => {
    if (busy.current || !preferencesReady || dataLoading) return;
    const content = text.trim();
    if (!content) {
      showMessage('확인해주세요', '오늘의 이야기를 입력해주세요.');
      return;
    }
    busy.current = true;
    setSaving(true);
    // fffju 디자인에는 공개범위 3종 UI가 없고 "비공개 ↔ 그룹 공유"만 있다.
    // 그룹을 하나도 안 고르면 private, 하나라도 고르면 friends(공유)로 저장한다. 수정할 때는 기존 값 유지.
    const selectedGroups = availableDiaryGroups(groupIds, groups.map(group => group.id));
    const visibility: Visibility = editing
      ? editing.visibility
      : selectedGroups.length > 0 ? 'friends' : 'private';
    const result = editing
      ? await updateEntry(editing.id, content, photos, visibility, topic !== editing.topic ? topic : undefined)
      : await addEntry(content, photos, visibility, selectedGroups, topic ?? 'other');
    busy.current = false;
    setSaving(false);
    if (!result.ok) {
      showMessage('저장 실패', result.error);
      return;
    }
    playUiEffect();
    if (!editing) {
      setText('');
      setPhotos([]);
      if (owner) {
        void saveDiaryWritePreferences(owner, {
          enabled: remember, topic: remember ? topic ?? 'other' : 'other', groupIds: remember ? selectedGroups : [],
        }).catch(() => showMessage('선택 기억하기', '일기는 저장했지만 다음 작성을 위한 선택은 기억하지 못했어요.'));
      }
      setGroupIds(remember ? selectedGroups : []);
      setTopic(remember ? topic ?? 'other' : 'other');
    }
    onSaved('entryId' in result && typeof result.entryId === 'string' ? result.entryId : undefined);
  };

  return (
    <DiaryWriteScreen
      hasBottomNav={!editId}
      diaryText={text}
      onChangeText={setText}
      dateLabel={dateLabelOf(editing?.createdAt ?? openedAt)}
      photoCountLabel={`${photos.length}/${MAX_PHOTOS}`}
      photos={photos}
      photoBusy={photoBusy}
      saving={saving || !preferencesReady || dataLoading}
      rememberSelections={editId ? undefined : remember}
      onToggleRemember={toggleRemember}
      onAddPhotos={addPhotos}
      onRemovePhoto={(id) => setPhotos((prev) => prev.filter((p) => p.id !== id))}
      // 수정할 때는 공유 그룹을 바꿀 수 없어서(서버 미지원) 그룹 선택지를 숨긴다.
      groups={editing ? [] : groups.map((g) => ({ id: g.id, name: g.name }))}
      selectedGroupIds={availableDiaryGroups(groupIds, groups.map(group => group.id))}
      onSelectPrivate={() => setGroupIds([])}
      onToggleGroup={(id) =>
        setGroupIds((prev) => (prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]))
      }
      onBack={onBack}
      onSubmit={submit}
      // '오늘의 주제'(선택) 줄. [2026-11-13] 수정할 때도 보인다(서버 PATCH topic). 끄고 켜기: lib/special-planet.ts 의 SHOW_TOPIC_PICKER
      topics={SHOW_TOPIC_PICKER ? DIARY_TOPICS : undefined}
      selectedTopic={topic}
      onToggleTopic={(id) => setTopic((prev) => (prev === id ? 'other' : (id as DiaryTopic)))}
    />
  );
}
