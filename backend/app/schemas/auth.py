from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class SignUpRequest(BaseModel):
    email: EmailStr
    password: str


class VerifySignupRequest(BaseModel):
    email: EmailStr
    token: str = Field(min_length=6, max_length=6, pattern=r"^[0-9]{6}$", repr=False)


class ResendSignupRequest(BaseModel):
    email: EmailStr


class ResendSignupResponse(BaseModel):
    message: str = "가입 신청이 가능한 주소라면 인증 메일이 발송돼요. 이미 인증한 계정은 로그인해주세요."
    expires_in: int = 600
    resend_after: int = 60


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class GoogleAuthRequest(BaseModel):
    # 프론트(expo-auth-session)가 구글에서 받은 ID 토큰. 회원가입·로그인 공용.
    id_token: str


class _AppleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)


class AppleAuthRequest(_AppleRequest):
    id_token: str = Field(
        max_length=8192, pattern=r"^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$", repr=False
    )
    nonce: str = Field(min_length=1, max_length=256, pattern=r"^[!-~]+$", repr=False)


class AppleStartRequest(_AppleRequest):
    platform: Literal["web", "android"]
    state: str = Field(min_length=1, max_length=256, pattern=r"^[A-Za-z0-9._~-]+$", repr=False)
    code_challenge: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$", repr=False)


class AppleStartResponse(BaseModel):
    authorization_url: str
    redirect_uri: str


class AppleExchangeRequest(_AppleRequest):
    code: str = Field(min_length=1, max_length=512, pattern=r"^[A-Za-z0-9._~-]+$", repr=False)
    code_verifier: str = Field(pattern=r"^[A-Za-z0-9._~-]{43,128}$", repr=False)


class AppleValidationError(BaseModel):
    detail: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    user_id: str


class SignUpResponse(BaseModel):
    user_id: str
    access_token: str | None = None
    refresh_token: str | None = None
    email_confirmation_required: bool = False


class DeleteAccountRequest(BaseModel):
    confirmation: str = Field(pattern="^탈퇴합니다$")


class RefreshRequest(BaseModel):
    refresh_token: str = Field(min_length=1, max_length=8192)
