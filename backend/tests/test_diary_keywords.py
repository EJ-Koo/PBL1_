from types import SimpleNamespace
from app import diary_keywords as kw


def test_batch_extracts_keywords_and_redacts_private_contact_data(monkeypatch):
    calls = []
    def chat(**args):
        calls.append(args)
        return {'keywords': [['발표 준비', '전시회', '전시회']]}
    monkeypatch.setattr(kw.llm_client, 'chat_json', chat)
    assert kw.extract_batch(['연락 test@example.com 010-1234-5678 https://example.com 발표 준비']) == [['발표 준비', '전시회']]
    assert 'test@example.com' not in calls[0]['user']
    assert '010-1234-5678' not in calls[0]['user']
    assert 'https://example.com' not in calls[0]['user']


def test_old_keywords_are_hidden_after_content_edit(monkeypatch):
    monkeypatch.setattr(kw.llm_client, 'is_configured', lambda: True)
    rows = [{'diary_id': 'a', 'diaries': {'content': '바뀐 일기'},
             'search_keywords_hash': kw.content_hash('옛 일기'), 'search_keywords': ['예전 키워드']}]
    assert kw.attach_keywords(rows) == ['a']
    assert rows[0]['search_keywords'] == []
    assert rows[0]['search_keywords_pending']
    rows[0]['search_keywords_hash'] = kw.content_hash('바뀐 일기')
    rows[0]['search_keywords'] = ['새 키워드']
    assert kw.attach_keywords(rows) == []
    assert rows[0]['search_keywords'] == ['새 키워드']


def test_missing_migration_and_disabled_ai_keep_existing_search_usable(monkeypatch):
    monkeypatch.setattr(kw.llm_client, 'is_configured', lambda: False)
    rows = [{'diary_id': 'a', 'diaries': {'content': '기록'}}]
    assert kw.attach_keywords(rows) == []
    assert rows[0]['search_keywords'] == []
    assert not rows[0]['search_keywords_pending']


def test_indexing_only_reads_owned_diaries_and_skips_edited_or_deleted_rows(monkeypatch):
    calls, writes = [], []
    class Query:
        def __init__(self, table): self.table = table; self.fields = None; self.filters = []
        def select(self, fields): self.fields = fields; return self
        def eq(self, key, value): self.filters.append((key, value)); return self
        def in_(self, key, value): self.filters.append((key, value)); return self
        def update(self, data): writes.append(data); return self
        def execute(self):
            calls.append((self.table, self.fields, self.filters))
            if self.table == 'stars': return SimpleNamespace(data=[{'diary_id':'a','search_keywords_hash':None}])
            if self.fields == 'content': return SimpleNamespace(data=[{'content':'수정된 기록'}])
            return SimpleNamespace(data=[{'id':'a','content':'이전 기록'}])
    monkeypatch.setattr(kw, 'supabase', SimpleNamespace(table=Query))
    monkeypatch.setattr(kw.llm_client, 'is_configured', lambda: True)
    monkeypatch.setattr(kw, 'extract_batch', lambda texts: [['과거 키워드']])
    kw.index_diaries('owner', ['a'])
    assert all(('user_id','owner') in filters for table,_,filters in calls if table == 'diaries')
    assert not writes
    assert not kw._pending
