from types import SimpleNamespace as NS
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from app.routers import auth


class UpstreamError(Exception):
    def __init__(self, status, code):
        super().__init__('SECRET upstream token and password details')
        self.status, self.code = status, code


def result(owner='user', session=True):
    return NS(user=NS(id=owner), session=NS(access_token=f'access-{owner}', refresh_token=f'refresh-{owner}') if session else None)


@pytest.fixture
def client(monkeypatch):
    api = FastAPI()
    api.include_router(auth.router)
    # Every call receives its own new auth client; never touch live Supabase.
    def fresh():
        return NS(auth=NS(verify_otp=lambda p: result(p['email']), resend=lambda p: None,
                          sign_up=lambda p: result(session=False), sign_in_with_password=lambda p: result(),
                          sign_in_with_id_token=lambda p: result()))
    monkeypatch.setattr(auth, 'new_auth_client', fresh)
    return TestClient(api)


def test_verify_official_email_type_and_token_response(client, monkeypatch):
    seen=[]
    monkeypatch.setattr(auth, 'new_auth_client', lambda: NS(auth=NS(verify_otp=lambda p: (seen.append(p), result())[1])))
    r=client.post('/auth/verify-signup', json={'email':'test@example.com','token':'012345'})
    assert r.status_code == 200
    assert r.json() == {'access_token':'access-user','refresh_token':'refresh-user','user_id':'user'}
    assert seen == [{'email':'test@example.com','token':'012345','type':'email'}]


@pytest.mark.parametrize('token',['','12345','1234567','12a456','１２３４５６','١٢٣٤٥٦','12345\n',123456,None])
def test_bad_otp_never_reaches_supabase(client,monkeypatch,token):
    def fail(): pytest.fail('invalid OTP reached auth client')
    monkeypatch.setattr(auth,'new_auth_client',fail)
    assert client.post('/auth/verify-signup',json={'email':'test@example.com','token':token}).status_code == 422


@pytest.mark.parametrize('path',['verify-signup','resend-signup'])
def test_bad_email_is_rejected(client,path):
    assert client.post('/auth/'+path,json={'email':'wrong','token':'123456'}).status_code == 422


@pytest.mark.parametrize('status,code,expected',[(403,'otp_expired',400),(400,'validation_failed',400),
    (429,'over_request_rate_limit',429),(429,'over_email_send_rate_limit',429),(500,'unexpected_failure',503),(None,'network',503)])
def test_verify_errors_are_safe_korean(client,monkeypatch,status,code,expected):
    def fail(_): raise UpstreamError(status,code)
    monkeypatch.setattr(auth,'new_auth_client',lambda:NS(auth=NS(verify_otp=fail)))
    response=client.post('/auth/verify-signup',json={'email':'test@example.com','token':'123456'})
    assert response.status_code == expected
    assert 'SECRET' not in response.text and '123456' not in response.text
    if expected == 429: assert response.headers['retry-after'] == '60'


def test_verify_does_not_accept_user_without_session(client,monkeypatch):
    monkeypatch.setattr(auth,'new_auth_client',lambda:NS(auth=NS(verify_otp=lambda _:result(session=False))))
    assert client.post('/auth/verify-signup',json={'email':'test@example.com','token':'123456'}).status_code == 400


def test_resend_uses_signup_and_does_not_create_user(client,monkeypatch):
    seen=[]
    monkeypatch.setattr(auth,'new_auth_client',lambda:NS(auth=NS(resend=lambda p:seen.append(p))))
    r=client.post('/auth/resend-signup',json={'email':'test@example.com'})
    assert r.status_code == 200 and r.json()['resend_after'] == 60 and r.json()['expires_in'] == 600
    assert seen == [{'email':'test@example.com','type':'signup'}]


@pytest.mark.parametrize('code',['user_not_found','user_already_exists','email_exists','email_not_confirmed'])
def test_resend_does_not_disclose_account_existence(client,monkeypatch,code):
    ordinary=client.post('/auth/resend-signup',json={'email':'test@example.com'}).json()
    def fail(_): raise UpstreamError(400,code)
    monkeypatch.setattr(auth,'new_auth_client',lambda:NS(auth=NS(resend=fail)))
    r=client.post('/auth/resend-signup',json={'email':'test@example.com'})
    assert r.status_code == 200 and r.json() == ordinary


def test_resend_respects_upstream_limits(client,monkeypatch):
    def fail(_): raise UpstreamError(429,'over_email_send_rate_limit')
    monkeypatch.setattr(auth,'new_auth_client',lambda:NS(auth=NS(resend=fail)))
    assert client.post('/auth/resend-signup',json={'email':'test@example.com'}).status_code == 429


def test_signup_confirmation_and_existing_link_flow_are_retained(client,monkeypatch):
    r=client.post('/auth/signup',json={'email':'test@example.com','password':'example-pass'})
    assert r.status_code==200 and r.json()['email_confirmation_required'] is True and r.json()['access_token'] is None
    monkeypatch.setattr(auth,'new_auth_client',lambda:NS(auth=NS(sign_up=lambda _:result())))
    r=client.post('/auth/signup',json={'email':'test@example.com','password':'example-pass'})
    assert r.json()['access_token']=='access-user' and not r.json()['email_confirmation_required']


def test_already_registered_signup_is_generic_and_signup_errors_are_sanitized(client,monkeypatch):
    def fail(_): raise UpstreamError(400,'user_already_exists')
    monkeypatch.setattr(auth,'new_auth_client',lambda:NS(auth=NS(sign_up=fail)))
    r=client.post('/auth/signup',json={'email':'test@example.com','password':'example-pass'})
    assert r.status_code==200 and r.json()['email_confirmation_required'] and 'SECRET' not in r.text
    def limited(_): raise UpstreamError(429,'over_email_send_rate_limit')
    monkeypatch.setattr(auth,'new_auth_client',lambda:NS(auth=NS(sign_up=limited)))
    assert client.post('/auth/signup',json={'email':'test@example.com','password':'example-pass'}).status_code==429


def test_email_and_google_login_unchanged(client):
    assert client.post('/auth/login',json={'email':'test@example.com','password':'example-pass'}).json()['access_token']=='access-user'
    assert client.post('/auth/google',json={'id_token':'mock-id-token'}).json()['access_token']=='access-user'


def test_unconfirmed_password_login_guides_to_resume(client,monkeypatch):
    def fail(_): raise UpstreamError(400,'email_not_confirmed')
    monkeypatch.setattr(auth,'new_auth_client',lambda:NS(auth=NS(sign_in_with_password=fail)))
    r=client.post('/auth/login',json={'email':'test@example.com','password':'example-pass'})
    assert r.status_code==403 and '이메일 인증 계속하기' in r.json()['detail']


def test_requests_use_isolated_auth_clients(client,monkeypatch):
    created=[]
    def fresh():
        local={}
        def verify(p):
            local['email']=p['email']
            return result(local['email'])
        created.append(local)
        return NS(auth=NS(verify_otp=verify))
    monkeypatch.setattr(auth,'new_auth_client',fresh)
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses=list(pool.map(lambda email:client.post('/auth/verify-signup',json={'email':email,'token':'123456'}),['a@example.com','b@example.com']))
    assert [r.json()['user_id'] for r in responses]==['a@example.com','b@example.com']
    assert len(created)==2 and created[0] is not created[1]
