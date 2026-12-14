import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');

function signOutBody(source) {
  const start = source.indexOf('async function signOut()');
  assert.ok(start >= 0, 'signOut function missing');
  const brace = source.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error('unbalanced signOut body');
}

/** Successful client shell logout must land on the client login page, not the SESSION_REQUIRED interstitial. */
test('client workspace menu logout hosts redirect to /ai-itrade/login after successful logout', () => {
  for (const name of ['business-workspace-host.tsx', 'client-host.tsx', 'personal-settings-host.tsx']) {
    const body = signOutBody(read(name));
    assert.match(body, /clientApi\("\/client\/auth\/logout"/, `${name} must call client logout`);
    assert.match(body, /router\.replace\("\/ai-itrade\/login"\)/, `${name} must replace to client login on success`);
    assert.doesNotMatch(body, /已退出，请重新登录/, `${name} must not treat successful logout as SESSION_REQUIRED interstitial`);
    assert.doesNotMatch(body, /replace\("\/login"\)/, `${name} must not send clients to admin /login`);
  }
});
