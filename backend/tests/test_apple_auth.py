import json
import logging
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from supabase import ClientOptions, create_client

from app.routers import auth


SUPABASE_URL = "https://project.example"
START = {"platform": "web", "state": "client-state_123", "code_challenge": "A" * 43}
NATIVE = {"id_token": "header.payload.signature", "nonce": "raw-nonce+value"}
EXCHANGE = {"code": "4cdb1ac5-3a7e-4ebf-9f36-f8fab52b13bd", "code_verifier": "x" * 43}
TOKENS = {"access_token": "fake-session", "refresh_token": "fake-refresh", "user_id": "fake-user"}


@pytest.fixture
def client(monkeypatch):
    def unexpected_auth_client():
        pytest.fail("unexpected Supabase auth call")

    monkeypatch.setattr(auth, "new_auth_client", unexpected_auth_client)
    monkeypatch.setattr(auth.settings, "supabase_url", f"{SUPABASE_URL}/")
    api = FastAPI()
    api.include_router(auth.router)
    return TestClient(api)


@pytest.fixture
def stub_supabase(monkeypatch):
    def install(respond):
        transport = httpx.MockTransport(respond)
        options = ClientOptions(
            auto_refresh_token=False,
            persist_session=False,
            httpx_client=httpx.Client(transport=transport),
        )
        monkeypatch.setattr(auth, "new_auth_client", lambda: create_client(
            SUPABASE_URL, "fake-key", options=options
        ))
        return options.httpx_client

    return install


@pytest.mark.parametrize("platform,callback", [
    ("web", "https://star2day.com/apple-callback"),
    ("android", "starex926app://apple-callback"),
])
def test_apple_start_uses_fixed_callback_and_s256(client, platform, callback):
    response = client.post("/auth/apple/start", json={**START, "platform": platform})

    assert response.status_code == 200
    body = response.json()
    assert body["redirect_uri"] == f"{callback}?state={START['state']}"
    url = urlsplit(body["authorization_url"])
    assert (url.scheme, url.netloc, url.path) == ("https", "project.example", "/auth/v1/authorize")
    assert parse_qs(url.query) == {
        "provider": ["apple"],
        "redirect_to": [body["redirect_uri"]],
        "code_challenge": [START["code_challenge"]],
        "code_challenge_method": ["s256"],
    }


@pytest.mark.parametrize("path,body,grant,payload", [
    ("", NATIVE, "id_token", {"provider": "apple", **NATIVE}),
    ("/exchange", EXCHANGE, "pkce", {
        "auth_code": EXCHANGE["code"], "code_verifier": EXCHANGE["code_verifier"],
    }),
])
def test_apple_exchanges_send_credentials_to_supabase_and_return_session(
    client, stub_supabase, path, body, grant, payload, caplog
):
    seen = []

    def respond(request):
        seen.append(request)
        return httpx.Response(200, json={
            "access_token": TOKENS["access_token"],
            "refresh_token": TOKENS["refresh_token"],
            "expires_in": 3600,
            "token_type": "bearer",
            "provider_token": "fake-provider-token",
            "user": {
                "id": TOKENS["user_id"],
                "app_metadata": {"provider": "apple"},
                "user_metadata": {},
                "aud": "authenticated",
                "created_at": "2026-01-01T00:00:00Z",
            },
        })

    with stub_supabase(respond), caplog.at_level(logging.DEBUG):
        response = client.post(f"/auth/apple{path}", json=body)

    assert response.status_code == 200
    assert response.json() == TOKENS
    request, = seen
    assert request.method == "POST"
    assert str(request.url) == f"{SUPABASE_URL}/auth/v1/token?grant_type={grant}"
    assert payload.items() <= json.loads(request.content).items()
    for secret in (*body.values(), TOKENS["access_token"], TOKENS["refresh_token"]):
        assert secret not in caplog.text


@pytest.mark.parametrize("path,body", [
    ("", {**NATIVE, "id_token": "private token"}),
    ("", {**NATIVE, "nonce": ["private-nonce"]}),
    ("", {"id_token": NATIVE["id_token"]}),
    ("/start", {**START, "state": "private-state&code=wrong"}),
    ("/start", {**START, "platform": "private-platform"}),
    ("/start", {**START, "code_challenge": "short-challenge"}),
    ("/start", {**START, "redirect_uri": "https://untrusted.example/callback"}),
    ("/exchange", {**EXCHANGE, "code": "private-code\n"}),
    ("/exchange", {**EXCHANGE, "code_verifier": "private-verifier"}),
])
def test_invalid_apple_requests_return_generic_validation_error(client, path, body):
    response = client.post(f"/auth/apple{path}", json=body)

    assert response.status_code == 422
    assert response.json() == {"detail": "Apple 로그인 요청이 올바르지 않습니다."}


def test_apple_malformed_json_returns_generic_validation_error(client):
    response = client.post(
        "/auth/apple", content='{"id_token":"private-token",',
        headers={"Content-Type": "application/json"},
    )

    assert response.status_code == 422
    assert response.json() == {"detail": "Apple 로그인 요청이 올바르지 않습니다."}


@pytest.mark.parametrize("upstream_status,status", [(200, 503), (400, 401), (429, 429), (500, 503)])
def test_apple_masks_upstream_errors(client, stub_supabase, upstream_status, status, caplog):
    def respond(_request):
        return httpx.Response(upstream_status, json={"msg": "private upstream detail"})

    with stub_supabase(respond), caplog.at_level(logging.DEBUG):
        response = client.post("/auth/apple/exchange", json=EXCHANGE)

    assert response.status_code == status
    for secret in ("private upstream detail", *EXCHANGE.values()):
        assert secret not in response.text
        assert secret not in caplog.text
