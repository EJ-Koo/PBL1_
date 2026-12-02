from uuid import uuid4
from types import SimpleNamespace
import pytest
from pydantic import ValidationError
from fastapi import HTTPException
from app.routers import group_comments as comments, group_social as social
from tests.test_group_social import DB, G, D


def test_verified_user_and_scoped_diary_are_forwarded(monkeypatch):
    db=DB({'id':'1'});monkeypatch.setattr(social,'supabase',db)
    client=uuid4();comments.send_comment(G,D,comments.CommentDraft(body=' hello ',client_id=client),'verified')
    name,payload=db.calls[0]
    assert name=='group_diary_comments_action'
    assert payload=={'p_user':'verified','p_group':str(G),'p_diary':str(D),'p_action':'send','p_data':{'body':'hello','client_id':str(client)}}

@pytest.mark.parametrize('body',['','  ','\n\t','x'*1001])
def test_empty_or_oversize_comments_are_rejected(body):
    with pytest.raises(ValidationError):comments.CommentDraft(body=body,client_id=uuid4())

def test_clients_cannot_choose_an_author():
    with pytest.raises(ValidationError):comments.CommentDraft(body='test',client_id=uuid4(),user_id='spoof')

@pytest.mark.parametrize('code,status',[('comment_not_found',404),('comment_retry_conflict',409),('comment_rate_limit',429),('invalid_comment',422)])
def test_comment_errors_are_mapped(monkeypatch,code,status):
    monkeypatch.setattr(social,'supabase',DB(error=code))
    with pytest.raises(HTTPException) as error:comments.delete_comment(G,D,1,'verified')
    assert error.value.status_code==status

def test_read_cursor_remains_a_lossless_string_and_delete_is_scoped(monkeypatch):
    db=DB({});monkeypatch.setattr(social,'supabase',db)
    comments.comments(G,D,9007199254740993,'verified')
    assert db.calls[0][1]['p_data']=={'before':'9007199254740993'}
    comments.delete_comment(G,D,9007199254740993,'verified')
    assert db.calls[1][1]['p_data']=={'id':'9007199254740993'}


def test_http_routes_validate_cursors_and_strip_unexpected_response_fields(monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import app
    from app.dependencies import get_current_user_id
    db=DB({'items':[],'has_more':False,'internal':'not-exposed'});monkeypatch.setattr(social,'supabase',db)
    app.dependency_overrides[get_current_user_id]=lambda:'verified'
    client=TestClient(app)
    try:
        url=f'/groups/{G}/diaries/{D}/comments'
        result=client.get(url+'?before=9007199254740993')
        assert result.status_code==200 and result.json()=={'items':[],'has_more':False}
        assert db.calls[-1][1]['p_data']['before']=='9007199254740993'
        before=len(db.calls)
        for cursor in ['0','-1','9223372036854775808','invalid']:
            assert client.get(url+'?before='+cursor).status_code==422
        assert client.post(url,json={'body':'hello','client_id':str(uuid4()),'author_id':'spoof'}).status_code==422
        assert len(db.calls)==before
    finally:
        app.dependency_overrides.pop(get_current_user_id,None)


def test_profile_photos_are_signed_once_per_author_and_raw_paths_removed(monkeypatch):
    calls=[]
    def shape(row,author):
        calls.append((author,row['avatar_path']))
        return {'avatar_url':'signed-photo'}
    monkeypatch.setattr(comments,'shape_profile',shape)
    cache={}
    for _ in range(2):
        row=comments.with_avatar({'author_id':'A','avatar_path':'A/profile/test.png'},cache)
        assert row['avatar_url']=='signed-photo' and 'avatar_path' not in row
    assert len(calls)==1
    assert comments.with_avatar({'author_id':None,'avatar_path':None})['avatar_url'] is None
