// Run after editing docs/terms-draft.md or docs/privacy-draft.md.
import { readFileSync, writeFileSync } from 'node:fs';
const documents = Object.fromEntries(['terms', 'privacy'].map(key => [key,
  readFileSync(new URL(`../../docs/${key}-draft.md`, import.meta.url), 'utf8').replace(/\r\n/g, '\n'),
]));
writeFileSync(new URL('../src/lib/legal-documents.json', import.meta.url), JSON.stringify(documents, null, 2) + '\n');
