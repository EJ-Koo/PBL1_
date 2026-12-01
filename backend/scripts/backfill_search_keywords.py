"""Backfill AI search keywords for existing own diaries, in bounded batches.

Run in backend: python scripts/backfill_search_keywords.py --apply
Without --apply, only reports pending counts. Never changes diary text or planets.
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import diary_keywords, llm_client
from app.db import supabase


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    if args.apply and not llm_client.is_configured():
        raise SystemExit('OPENAI_API_KEY and LLM_MODEL must be configured.')
    offset = 0
    checked = pending = 0
    while True:
        rows = supabase.table('diaries').select('id,user_id,content').order('id').range(offset, offset+199).execute().data or []
        if not rows:
            break
        stars = supabase.table('stars').select('diary_id,search_keywords_hash').in_('diary_id',[r['id'] for r in rows]).execute().data or []
        hashes = {str(r['diary_id']):r.get('search_keywords_hash') for r in stars}
        by_owner = {}
        for row in rows:
            checked += 1
            if str(row['id']) in hashes and hashes[str(row['id'])] != diary_keywords.content_hash(row['content']):
                pending += 1
                by_owner.setdefault(row['user_id'],[]).append(str(row['id']))
        if args.apply:
            for owner, ids in by_owner.items():
                for i in range(0,len(ids),diary_keywords.BATCH_SIZE):
                    diary_keywords.index_diaries(owner,ids[i:i+diary_keywords.BATCH_SIZE])
        offset += len(rows)
    print(f'Checked {checked}; needed indexing {pending}. ' + ('Apply attempted; run audit again to verify remaining entries.' if args.apply else 'Audit only; database unchanged.'))


if __name__ == '__main__':
    main()
