from uuid import UUID
from fastapi import APIRouter, Depends, Path, Query
from pydantic import BaseModel, ConfigDict, Field, model_validator
from app.dependencies import get_current_user_id
from app.routers.group_social import rpc
from app.routers.profiles import _shape as shape_profile

router = APIRouter(prefix='/groups/{group_id}/diaries/{diary_id}/comments', tags=['group-comments'])
MAX_ID = 9223372036854775807

class Comment(BaseModel):
    id: str
    author_id: str | None
    nickname: str
    avatar_url: str | None = None
    body: str
    created_at: str

class CommentPage(BaseModel):
    items: list[Comment]
    has_more: bool

class CommentDraft(BaseModel):
    model_config = ConfigDict(extra='forbid')
    body: str = Field(min_length=1, max_length=1000)
    client_id: UUID
    @model_validator(mode='after')
    def trim(self):
        self.body = self.body.strip()
        if not self.body:
            raise ValueError('답글을 입력해주세요.')
        return self

class DeletedComment(BaseModel):
    id: str

def action(user, group_id, diary_id, name, data=None):
    return rpc('group_diary_comments_action', {'p_user': user, 'p_group': str(group_id),
        'p_diary': str(diary_id), 'p_action': name, 'p_data': data or {}})

def with_avatar(row, cache=None):
    cache = {} if cache is None else cache
    author, path = row.get('author_id'), row.pop('avatar_path', None)
    key = (author, path)
    if key not in cache:
        cache[key] = shape_profile({'avatar_path': path}, author).get('avatar_url') if author and path else None
    row['avatar_url'] = cache[key]
    return row

@router.get('', response_model=CommentPage)
def comments(group_id: UUID, diary_id: UUID, before: int | None = Query(None, gt=0, le=MAX_ID), user: str = Depends(get_current_user_id)):
    result = action(user, group_id, diary_id, 'list', {'before': str(before)} if before else {})
    cache = {}
    result['items'] = [with_avatar(row, cache) for row in result.get('items', [])]
    return result

@router.post('', response_model=Comment)
def send_comment(group_id: UUID, diary_id: UUID, draft: CommentDraft, user: str = Depends(get_current_user_id)):
    return with_avatar(action(user, group_id, diary_id, 'send', {'body': draft.body, 'client_id': str(draft.client_id)}))

@router.delete('/{comment_id}', response_model=DeletedComment)
def delete_comment(group_id: UUID, diary_id: UUID, comment_id: int = Path(gt=0, le=MAX_ID), user: str = Depends(get_current_user_id)):
    return action(user, group_id, diary_id, 'delete', {'id': str(comment_id)})
