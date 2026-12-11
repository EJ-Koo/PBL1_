from urllib.parse import urlencode

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute

from app.config import settings
from app.db import new_auth_client, supabase
from app import ai_client
from app.dependencies import get_current_user_id
from app.schemas.auth import (
    AppleAuthRequest,
    AppleExchangeRequest,
    AppleStartRequest,
    AppleStartResponse,
    AppleValidationError,
    GoogleAuthRequest, DeleteAccountRequest,
    VerifySignupRequest, ResendSignupRequest, ResendSignupResponse,
    LoginRequest,
    RefreshRequest,
    SignUpRequest,
    SignUpResponse,
    TokenResponse,
)

router = APIRouter(prefix="/auth", tags=["auth"])


class _AppleRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def handle(request: Request):
            try:
                return await handler(request)
            except RequestValidationError:
                # FastAPI's default 422 response includes the rejected input.
                raise HTTPException(422, "Apple 로그인 요청이 올바르지 않습니다.") from None

        return handle


_apple_router = APIRouter(
    prefix="/apple",
    route_class=_AppleRoute,
    responses={422: {"model": AppleValidationError}},
)
_APPLE_CALLBACKS = {
    "web": "https://star2day.com/apple-callback",
    "android": "starex926app://apple-callback",
}
_APPLE_AUTH_FAILED = "Apple 로그인에 실패했습니다."


def _apple_auth_error(error: Exception) -> HTTPException:
    status = str(getattr(error, "status", ""))
    if status in {"400", "401", "403", "422"}:
        return HTTPException(401, _APPLE_AUTH_FAILED)
    if status == "429":
        return HTTPException(429, "로그인 요청이 너무 많아요. 잠시 후 다시 시도해주세요.")
    return HTTPException(503, "로그인 서버에 연결하지 못했어요. 잠시 후 다시 시도해주세요.")


def _apple_token_response(result) -> TokenResponse:
    session, user = result.session, result.user
    if not (session and user and session.access_token and session.refresh_token and user.id):
        raise HTTPException(401, _APPLE_AUTH_FAILED)
    return TokenResponse(
        access_token=session.access_token,
        refresh_token=session.refresh_token,
        user_id=user.id,
    )


def _signup_auth_error(error: Exception, *, verification: bool = False) -> HTTPException:
    # Never expose upstream messages (which can include credentials or internals).
    code = str(getattr(error, "code", ""))
    status = str(getattr(error, "status", ""))
    if status == "429" or code in {"over_email_send_rate_limit", "over_request_rate_limit"}:
        return HTTPException(429, "인증 요청 또는 이메일 발송 한도를 초과했어요. 잠시 후 다시 시도해주세요.", headers={"Retry-After": "60"})
    if status not in {"400", "401", "403", "422"}:
        return HTTPException(503, "인증 서버에 연결하지 못했어요. 잠시 후 다시 시도해주세요.")
    if verification:
        # Supabase uses otp_expired for both invalid and expired email OTPs.
        return HTTPException(400, "인증번호가 올바르지 않거나 만료됐어요. 번호를 확인하거나 다시 발송해주세요.")
    if code in {"weak_password", "validation_failed", "email_address_invalid", "email_address_not_authorized"}:
        return HTTPException(400, "이메일 형식과 비밀번호 조건을 확인해주세요.")
    return HTTPException(400, "가입 인증을 진행하지 못했어요. 입력 내용을 확인하거나 잠시 후 다시 시도해주세요.")


@router.post("/verify-signup", response_model=TokenResponse)
def verify_signup(payload: VerifySignupRequest):
    try:
        result = new_auth_client().auth.verify_otp({"email": payload.email, "token": payload.token, "type": "email"})
    except Exception as error:
        raise _signup_auth_error(error, verification=True) from None
    if not result.session or not result.user:
        raise HTTPException(400, "이메일 인증을 완료하지 못했어요. 인증번호를 확인해주세요.")
    return TokenResponse(access_token=result.session.access_token,
                         refresh_token=result.session.refresh_token, user_id=result.user.id)


@router.post("/resend-signup", response_model=ResendSignupResponse)
def resend_signup(payload: ResendSignupRequest):
    try:
        new_auth_client().auth.resend({"email": payload.email, "type": "signup"})
    except Exception as error:
        # Same result for unknown, already-confirmed and eligible addresses.
        if str(getattr(error, "code", "")) not in {"user_not_found", "user_already_exists", "email_exists", "email_not_confirmed"}:
            raise _signup_auth_error(error) from None
    return ResendSignupResponse()


@router.post("/signup", response_model=SignUpResponse)
def signup(payload: SignUpRequest):
    client = new_auth_client()
    try:
        result = client.auth.sign_up(
            {"email": payload.email, "password": payload.password}
        )
    except Exception as error:
        if str(getattr(error, "code", "")) in {"user_already_exists", "email_exists"}:
            return SignUpResponse(user_id="", email_confirmation_required=True)
        raise _signup_auth_error(error) from None

    if not result.user:
        raise HTTPException(status_code=400, detail="회원가입 요청을 완료하지 못했어요. 잠시 후 다시 시도해주세요.")

    if not result.session:
        return SignUpResponse(user_id=result.user.id, email_confirmation_required=True)

    return SignUpResponse(
        user_id=result.user.id,
        access_token=result.session.access_token,
        refresh_token=result.session.refresh_token,
    )


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest):
    client = new_auth_client()
    try:
        result = client.auth.sign_in_with_password(
            {"email": payload.email, "password": payload.password}
        )
    except Exception as error:
        if str(getattr(error, "code", "")) == "email_not_confirmed":
            raise HTTPException(403, "이메일 인증이 필요해요. ‘이메일 인증 계속하기’를 이용해주세요.") from None
        raise HTTPException(status_code=401, detail="Invalid email or password") from None

    return TokenResponse(
        access_token=result.session.access_token,
        refresh_token=result.session.refresh_token,
        user_id=result.user.id,
    )


@router.post("/google", response_model=TokenResponse)
def google(payload: GoogleAuthRequest):
    # 구글 ID 토큰을 Supabase 세션으로 교환한다. 계정이 없으면 Supabase가 자동 생성하므로
    # 회원가입·로그인이 같은 경로로 처리된다. (Supabase 대시보드에서 Google provider 활성화 필요)
    client = new_auth_client()
    try:
        result = client.auth.sign_in_with_id_token(
            {"provider": "google", "token": payload.id_token}
        )
    except Exception:
        raise HTTPException(status_code=401, detail="Google 로그인에 실패했습니다.")

    if not result.session or not result.user:
        raise HTTPException(status_code=401, detail="Google 로그인에 실패했습니다.")

    return TokenResponse(
        access_token=result.session.access_token,
        refresh_token=result.session.refresh_token,
        user_id=result.user.id,
    )


@_apple_router.post("", response_model=TokenResponse)
def apple(payload: AppleAuthRequest) -> TokenResponse:
    try:
        result = new_auth_client().auth.sign_in_with_id_token(
            {"provider": "apple", "token": payload.id_token, "nonce": payload.nonce}
        )
    except Exception as error:
        raise _apple_auth_error(error) from None
    return _apple_token_response(result)


@_apple_router.post("/start", response_model=AppleStartResponse)
def apple_start(payload: AppleStartRequest) -> AppleStartResponse:
    callback_query = urlencode({"state": payload.state})
    redirect_uri = f"{_APPLE_CALLBACKS[payload.platform]}?{callback_query}"
    authorize_query = urlencode({
        "provider": "apple",
        "redirect_to": redirect_uri,
        "code_challenge": payload.code_challenge,
        "code_challenge_method": "s256",
    })
    return AppleStartResponse(
        authorization_url=f"{settings.supabase_url.rstrip('/')}/auth/v1/authorize?{authorize_query}",
        redirect_uri=redirect_uri,
    )


@_apple_router.post("/exchange", response_model=TokenResponse)
def apple_exchange(payload: AppleExchangeRequest) -> TokenResponse:
    try:
        result = new_auth_client().auth.exchange_code_for_session(
            {"auth_code": payload.code, "code_verifier": payload.code_verifier}
        )
    except Exception as error:
        raise _apple_auth_error(error) from None
    return _apple_token_response(result)


router.include_router(_apple_router)


@router.post("/logout")
def logout(authorization: str = Header(...)):
    token = authorization.removeprefix("Bearer ")
    try:
        supabase.auth.admin.sign_out(token, scope="local")
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    return {"status": "ok"}


@router.get("/me")
def me(user_id: str = Depends(get_current_user_id)):
    return {"user_id": user_id}


@router.post("/refresh", response_model=TokenResponse)
def refresh(payload: RefreshRequest):
    try:
        result = new_auth_client().auth.refresh_session(payload.refresh_token)
    except Exception as error:
        if str(getattr(error, "status", "")) in ("400", "401", "403"):
            raise HTTPException(status_code=401, detail="로그인이 만료됐어요. 다시 로그인해주세요.")
        raise HTTPException(status_code=503, detail="로그인 서버에 연결하지 못했어요. 잠시 후 다시 시도해주세요.")
    if not result.session or not result.user:
        raise HTTPException(status_code=401, detail="로그인이 만료됐어요. 다시 로그인해주세요.")
    return TokenResponse(access_token=result.session.access_token,
                         refresh_token=result.session.refresh_token, user_id=result.user.id)


@router.delete('/account', status_code=204)
def delete_my_account(payload: DeleteAccountRequest, user_id: str = Depends(get_current_user_id)):
    from fastapi import Response
    # RPC validates the installed deletion trigger before touching any files.
    # Delete via Storage API (not SQL), including unused uploads owned by this user.
    try:
        supabase.rpc('account_storage_for_deletion', {'p_user': user_id}).execute()
        ai_client.forget_account(user_id)
        for _ in range(1000):
            rows = supabase.rpc('account_storage_for_deletion', {'p_user': user_id}).execute().data
            if not isinstance(rows, list):
                raise ValueError('invalid storage response')
            if not rows:
                break
            buckets = {}
            for row in rows:
                buckets.setdefault(row['bucket_id'], []).append(row['name'])
            for bucket, paths in buckets.items():
                supabase.storage.from_(bucket).remove(paths)
        else:
            raise HTTPException(503, '사진 정리가 아직 끝나지 않았어요. 다시 시도해주세요.')
        supabase.auth.admin.delete_user(user_id)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(503, '탈퇴를 완료하지 못했어요. 일부 사진이 정리됐을 수 있어요. 잠시 후 다시 시도해주세요.') from None
    return Response(status_code=204)
