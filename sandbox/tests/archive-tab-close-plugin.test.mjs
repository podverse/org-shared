import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const pluginUrl = pathToFileURL(
  path.resolve(import.meta.dirname, '../image/plugins/org-archive-tab-close/tui.ts')
).href

test('archive tab-close plugin closes the tab on session.archived', () => {
  const script = `
    const { default: plugin } = await import(${JSON.stringify(pluginUrl)});
    const events = [];
    const closed = [];
    let unsubscribed = false;
    const context = {
      data: {
        on(type, handler) {
          events.push({ type, handler });
          return () => { unsubscribed = true };
        },
      },
      ui: {
        tabs: {
          close(sessionID) {
            closed.push(sessionID);
            return true;
          },
        },
      },
    };
    const stop = plugin.setup(context);
    for (const event of events) event.handler({ data: { sessionID: 'ses_test' } });
    stop();
    console.log(JSON.stringify({
      id: plugin.id,
      events: events.map((event) => event.type),
      closed,
      unsubscribed,
    }));
  `
  const result = spawnSync(
    process.execPath,
    ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', '--input-type=module', '-e', script],
    { encoding: 'utf8' }
  )
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(JSON.parse(result.stdout), {
    id: 'org.archive-tab-close',
    events: ['session.archived'],
    closed: ['ses_test'],
    unsubscribed: true,
  })
})
