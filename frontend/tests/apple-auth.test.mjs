import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/apple-auth.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function fixture(platform) {
  const calls = [];
  const storage = new Map();
  const sessions = [];
  const exports = {};
  const dependencies = {
    'expo-crypto': {
      getRandomBytesAsync: async size => randomBytes(size),
      digestStringAsync: async (_, value) => createHash('sha256').update(value).digest('base64'),
      CryptoDigestAlgorithm: { SHA256: 'sha256' },
      CryptoEncoding: { BASE64: 'base64' },
    },
    './session-storage': {
      appleOAuthStorage: {
        setItem: async value => storage.set('pending', value),
        getItem: async () => storage.get('pending'),
        removeItem: async () => storage.delete('pending'),
      },
    },
    './api-config': { API_BASE_URL: 'https://api.star2day.test' },
    './auth-session': {
      authSession: {
        getRevision: () => sessions.length,
        getSnapshot: () => ({ session: sessions[0] ?? null }),
        establish: async session => sessions.push(session),
      },
      emailFromIdToken: () => 'user@example.test',
      async apiFetch(url, options) {
        const payload = JSON.parse(options.body);
        calls.push({ url, payload });
        const redirect = platform === 'web' ? 'https://star2day.com/apple-callback' : 'starex926app://apple-callback';
        const data = url.endsWith('/start')
          ? { authorization_url: 'https://provider.example.test', redirect_uri: redirect + '?state=' + payload.state }
          : { access_token: 'access', refresh_token: 'refresh', user_id: 'user' };
        return { ok: true, json: async () => data };
      },
    },
  };
  const window = {
    location: { origin: 'https://star2day.com' },
  };
  vm.runInNewContext(compiled, { exports, require: name => dependencies[name], URL, window });
  return { ...exports, calls, sessions, storage };
}

for (const platform of ['web', 'android']) {
  test(`Apple ${platform} callback redeems the matching PKCE transaction once`, async () => {
    const flow = fixture(platform);
    const { redirectUri } = await flow.startAppleOAuth(platform);
    const state = new URL(redirectUri).searchParams.get('state');
    assert.equal(flow.calls[0].payload.state, state);
    assert.equal(flow.calls[0].payload.code_verifier, undefined);

    await assert.rejects(flow.completeAppleOAuth('wrong-state', 'code'), /만료/);
    assert.equal(flow.calls.length, 1);
    assert.equal(await flow.completeAppleOAuth(state, 'code'), true);
    const { code, code_verifier: verifier } = flow.calls[1].payload;
    assert.equal(code, 'code');
    assert.equal(createHash('sha256').update(verifier).digest('base64url'), flow.calls[0].payload.code_challenge);
    assert.equal(flow.sessions[0].email, 'user@example.test');
    assert.equal(flow.storage.size, 0);
    await assert.rejects(flow.completeAppleOAuth(state, 'code'), /만료/);
    assert.equal(flow.calls.length, 2);
  });
}
