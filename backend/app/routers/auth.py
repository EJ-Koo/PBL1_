from fastapi import APIRouter, Depends, Header, HTTPException

from app.db import new_auth_client, supabase
from app import ai_client
from app.dependencies import get_current_user_id
from app.schemas.auth import (
    GoogleAuthRequest, DeleteAccountRequest,
    LoginRequest,
    RefreshRequest,
    SignUpRequest,
    SignUpResponse,
    TokenResponse,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/signup", response_model=SignUpResponse)
def signup(payload: SignUpRequest):
    client = new_auth_client()
    try:
        result = client.auth.sign_up(
            {"email": payload.email, "password": payload.password}
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

    if not result.user:
        raise HTTPException(status_code=400, detail="Sign up failed")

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
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid email or password")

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
