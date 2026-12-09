"""Remove known per-account files only; never remove shared models/projectors."""
from pathlib import Path
from uuid import UUID

def remove_account_files(data_dir: Path, user_id: str, names: tuple[str, ...]) -> None:
    account = str(UUID(user_id))
    users = (Path(data_dir) / 'users').resolve()
    target = users / account
    if target.is_symlink() or target.resolve().parent != users:
        raise ValueError('invalid account storage path')
    for name in names:
        path = target / name
        if path.is_symlink():
            raise ValueError('invalid account file')
        path.unlink(missing_ok=True)
