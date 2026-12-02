from uuid import uuid4
from types import SimpleNamespace
import pytest
from pydantic import ValidationError
from fastapi import HTTPException
from app.routers import group_social as social
from scripts import group_push_worker as worker
from tests.test_group_social import DB,G,D


def test_poke_uses_authenticated_sender_and_idempotency_key(monkeypatch):
    db=DB({'id':'1','queued':True,'cooldown_seconds':60});monkeypatch.setattr(social,'supabase',db)
    key=uuid4();social.poke_member(G,D,social.PokeDraft(client_id=key),'verified')
    assert db.calls==[('send_group_member_poke',{'p_user':'verified','p_group':str(G),'p_recipient':str(D),'p_client':str(key)})]
    with pytest.raises(ValidationError):social.PokeDraft(client_id=key,p_user='spoof')

@pytest.mark.parametrize('code,status',[('poke_self',422),('poke_rate_limit',429),('poke_retry_conflict',409),('poke_unavailable',409)])
def test_poke_errors_are_safe(monkeypatch,code,status):
    monkeypatch.setattr(social,'supabase',DB(error=code))
    with pytest.raises(HTTPException) as error:social.poke_member(G,D,social.PokeDraft(client_id=uuid4()),'verified')
    assert error.value.status_code==status


def test_poke_worker_uses_poke_message_and_existing_group_channel(monkeypatch):
    sent=[]
    monkeypatch.setattr(worker.httpx,'post',lambda *args,**kwargs:sent.append(kwargs['json']) or SimpleNamespace(raise_for_status=lambda:None,json=lambda:{'data':{'status':'ok'}}))
    job={'valid':True,'platform':'expo','kind':'poke','subscription':{'token':'ExpoPushToken[test]'},'user_id':'recipient','group_id':'g','source_id':'1'}
    assert worker.send(job)=='sent'
    assert sent[0]['body']=='그룹 멤버가 나를 콕 찔렀어요.'
    assert sent[0]['data']['kind']=='poke' and sent[0]['channelId']=='groups'
    assert worker.send({**job,'valid':False})=='skip' and len(sent)==1


def test_poke_http_requires_auth_and_rejects_author_spoofing(monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import app
    from app.dependencies import get_current_user_id
    db=DB({'id':'1','queued':True,'cooldown_seconds':60,'secret':'never expose'});monkeypatch.setattr(social,'supabase',db)
    client=TestClient(app);url=f'/groups/{G}/members/{D}/poke';key=str(uuid4())
    assert client.post(url,json={'client_id':key}).status_code==422
    assert db.calls==[]
    app.dependency_overrides[get_current_user_id]=lambda:'verified'
    try:
        result=client.post(url,json={'client_id':key})
        assert result.status_code==200 and result.json()=={'id':'1','queued':True,'cooldown_seconds':60}
        assert client.post(url,json={'client_id':key,'sender_id':'spoof'}).status_code==422
        assert client.post(f'/groups/{G}/members/not-a-uuid/poke',json={'client_id':key}).status_code==422
        assert len(db.calls)==1
    finally:app.dependency_overrides.pop(get_current_user_id,None)
