import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
export function browser(page) {
  const cli = (args, input) => {
    const value = JSON.parse(execFileSync('orca', [...args, '--json'], { input, encoding: 'utf8', timeout: 45000, maxBuffer: 8e6 }));
    assert.equal(value.ok, true, value.error?.code); return value.result;
  };
  const evaluate = expression => {
    let value = cli(['eval', '--page', page, '--expression', `(async()=>({value:await eval(${JSON.stringify(expression)})}))()`]).result;
    if (typeof value === 'string') value = JSON.parse(value); return value.value;
  };
  const control = (role, name, selector) => {
    const snapshot = cli(['snapshot', '--page', page, '--interactive', ...(selector ? ['--selector', selector] : [])]);
    const used = new Set([...snapshot.snapshot.matchAll(/ref=(e[0-9]+)/g)].map(match => match[1]));
    const values = Object.entries(snapshot.refs).filter(([id, value]) => used.has(id) && value.role === role &&
      (typeof name === 'string' ? value.name === name : name.test(value.name)));
    assert.equal(values.length, 1, String(name)); return { ref: '@' + values[0][0], url: snapshot.url };
  };
  return { cli, evaluate, control,
    wait: text => cli(['wait', '--page', page, '--text', text, '--timeout', '15000']),
    activate(name, selector) {
      const current = control('button', name, selector);
      cli(['focus', '--page', page, '--element', current.ref, '--expect-url', current.url]);
      return cli(['keypress', '--page', page, '--key', 'Enter', '--expect-url', current.url]);
    },
    fill(name, value, selector) { const current = control('textbox', name, selector); return cli(['fill', '--page', page, '--element', current.ref, '--value-stdin', '--expect-url', current.url], value); },
    select(name, value, selector) { const current = control('combobox', name, selector); return cli(['select', '--page', page, '--element', current.ref, '--value', value, '--expect-url', current.url]); },
  };
}
