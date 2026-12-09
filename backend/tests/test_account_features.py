from types import SimpleNamespace as NS
import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from app.routers import auth
from app.schemas.auth import DeleteAccountRequest

def test_delete_requires_confirmation():
    with pytest.raises(ValidationError): DeleteAccountRequest(confirmation='yes')

def test_account_deletion_cleans_owned_objects_before_deleting_only_verified_user(monkeypatch):
    events = []
    monkeypatch.setattr(auth.ai_client, 'forget_account', lambda uid: None)
    batches = iter([[], [{'bucket_id': 'diary-photos', 'name': 'owner/profile/old.jpg'}], []])
    def rpc(name, values):
        assert name == 'account_storage_for_deletion' and values == {'p_user': 'verified-owner'}
        return NS(execute=lambda: NS(data=next(batches)))
    monkeypatch.setattr(auth, 'supabase', NS(rpc=rpc,
        storage=NS(from_=lambda bucket: NS(remove=lambda paths: events.append((bucket, paths)))),
        auth=NS(admin=NS(delete_user=lambda uid: events.append(('delete', uid))))))
    assert auth.delete_my_account(DeleteAccountRequest(confirmation='탈퇴합니다'), 'verified-owner').status_code == 204
    assert events == [('diary-photos', ['owner/profile/old.jpg']), ('delete', 'verified-owner')]

def test_storage_or_missing_migration_failure_does_not_delete_account(monkeypatch):
    def broken(*_): raise RuntimeError('storage offline')
    deleted = []
    monkeypatch.setattr(auth, 'supabase', NS(rpc=lambda *_: NS(execute=broken), auth=NS(admin=NS(delete_user=deleted.append))))
    with pytest.raises(HTTPException) as e: auth.delete_my_account(DeleteAccountRequest(confirmation='탈퇴합니다'), 'owner')
    assert e.value.status_code == 503 and deleted == []


def test_ai_cleanup_failure_does_not_delete_account_or_photos(monkeypatch):
    deleted = []
    def fail(_): raise RuntimeError('AI cleanup unavailable')
    monkeypatch.setattr(auth.ai_client, 'forget_account', fail)
    monkeypatch.setattr(auth, 'supabase', NS(rpc=lambda *_: NS(execute=lambda: NS(data=[])), auth=NS(admin=NS(delete_user=deleted.append))))
    with pytest.raises(HTTPException): auth.delete_my_account(DeleteAccountRequest(confirmation='탈퇴합니다'), 'owner')
    assert deleted == []


def test_delete_route_ignores_a_forged_user_id_and_requires_authentication(monkeypatch):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    app = FastAPI()
    app.include_router(auth.router)
    app.dependency_overrides[auth.get_current_user_id] = lambda: 'verified-owner'
    deleted = []
    monkeypatch.setattr(auth.ai_client, 'forget_account', lambda _: None)
    monkeypatch.setattr(auth, 'supabase', NS(rpc=lambda *_: NS(execute=lambda: NS(data=[])), auth=NS(admin=NS(delete_user=deleted.append))))
    client = TestClient(app)
    response = client.request('DELETE', '/auth/account', json={'confirmation': '탈퇴합니다', 'user_id': 'someone-else'})
    assert response.status_code == 204 and deleted == ['verified-owner']
    app.dependency_overrides.clear()
    assert client.request('DELETE', '/auth/account', json={'confirmation': '탈퇴합니다'}).status_code == 422

def test_ai_account_cleanup_requires_authenticated_acknowledgment(monkeypatch):
    from app import ai_client
    monkeypatch.setattr(ai_client.settings, 'ai_service_url', 'https://ai.example.com')
    monkeypatch.setattr(ai_client.settings, 'ai_service_token', '')
    with pytest.raises(RuntimeError): ai_client.forget_account('owner')
    monkeypatch.setattr(ai_client.settings, 'ai_service_token', 'test-token')
    monkeypatch.setattr(ai_client, '_post', lambda path, payload: NS(json=lambda: {'removed': False}))
    with pytest.raises(RuntimeError): ai_client.forget_account('owner')
    monkeypatch.setattr(ai_client, '_post', lambda path, payload: NS(json=lambda: {'removed': True}))
    ai_client.forget_account('owner')
