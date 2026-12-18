import {setTimeout as delay} from 'node:timers/promises';

const lastSelection = new WeakMap();

// Hidden Mac windows cannot drive a native popup. Focus the select and use
// Chromium's type-ahead to retain the browser's trusted input/change events.
export async function typeSelectOption(contents, selector, value) {
  const element = 'document.querySelector(' + JSON.stringify(selector) + ')';
  const current = () => contents.executeJavaScript(element + '?.value');
  // A user focuses the control even when reselecting its current option.
  await contents.executeJavaScript(element + '.focus()');
  if (await current() === value) return;
  // Chromium groups keystrokes made within one second into a single query.
  // A second selection on the same control must start its own query.
  const last = lastSelection.get(contents);
  if (last && last.selector === selector) {
    const remaining = 1150 - (Date.now() - last.time);
    if (remaining > 0) await delay(remaining);
  }
  const label = await contents.executeJavaScript(`(() => {
    const field = ${element};
    return Array.from(field.options).find(option => option.value === ${JSON.stringify(value)}).label.trim();
  })()`);
  for (const keyCode of label) {
    contents.sendInputEvent({type:'char', keyCode});
    await delay(80);
    if (await current() === value) break;
  }
  lastSelection.set(contents, {selector, time:Date.now()});
  await delay(150);
}

// The hidden macOS window has no system menu to dispatch Command+A.
export async function selectAllText(contents, key) {
  if (process.platform !== 'darwin') return key('A', ['control']);
  contents.selectAll();
  await delay(80);
}
