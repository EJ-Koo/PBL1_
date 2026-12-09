from pathlib import Path
import importlib.util
import pytest
spec = importlib.util.spec_from_file_location('account_cleanup', Path(__file__).resolve().parents[2] / 'ai/src/account_cleanup.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
UID = 'c1903772-b290-432e-9add-40b1ec3a84e2'

def test_cleanup_removes_only_named_account_files_and_is_repeatable(tmp_path):
    mine = tmp_path / 'users' / UID
    mine.mkdir(parents=True)
    (mine / 'stars.json').write_text('private')
    (mine / 'keep.txt').write_text('other')
    (tmp_path / 'projector_pca.npz').write_text('shared')
    module.remove_account_files(tmp_path, UID, ('stars.json', 'embeddings.npy'))
    module.remove_account_files(tmp_path, UID, ('stars.json', 'embeddings.npy'))
    assert not (mine / 'stars.json').exists()
    assert (mine / 'keep.txt').read_text() == 'other'
    assert (tmp_path / 'projector_pca.npz').read_text() == 'shared'

def test_cleanup_rejects_paths_outside_uuid_account(tmp_path):
    with pytest.raises(ValueError): module.remove_account_files(tmp_path, '../other', ('stars.json',))
