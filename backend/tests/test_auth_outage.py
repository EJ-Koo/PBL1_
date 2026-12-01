from types import SimpleNamespace
import pytest
from fastapi import HTTPException
from app import dependencies

@pytest.mark.parametrize("status,expected",[(400,401),(401,401),(403,401),(429,503),(500,503),(503,503),(None,503)])
def test_auth_outages_never_masquerade_as_expired_credentials(monkeypatch,status,expected):
    error=RuntimeError("service failure")
    if status is not None: error.status=status
    def get_user(_token): raise error
    monkeypatch.setattr(dependencies,"supabase",SimpleNamespace(auth=SimpleNamespace(get_user=get_user)))
    with pytest.raises(HTTPException) as exc: dependencies.get_current_user_id("Bearer example")
    assert exc.value.status_code==expected

def test_authorization_still_rejects_missing_user_and_accepts_verified_owner(monkeypatch):
    client=SimpleNamespace(get_user=lambda _token:SimpleNamespace(user=None))
    monkeypatch.setattr(dependencies,"supabase",SimpleNamespace(auth=client))
    with pytest.raises(HTTPException) as exc: dependencies.get_current_user_id("Bearer example")
    assert exc.value.status_code==401
    client.get_user=lambda _token:SimpleNamespace(user=SimpleNamespace(id="verified-owner"))
    assert dependencies.get_current_user_id("Bearer example")=="verified-owner"
