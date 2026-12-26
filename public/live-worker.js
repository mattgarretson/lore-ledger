// One live-updates connection for every open tab. A browser allows about six connections to a
// site, so a stream in each tab left none for loading a page or saving it.

/** @type {Set<MessagePort>} */
const tabs = new Set();
/** @type {EventSource | undefined} */
let events;
/** @type {{ version: unknown, boot: unknown } | undefined} */
let latest;

function listen() {
  events = new EventSource('/api/events');
  // It reconnects by itself, and the hello that follows says what was missed.
  events.addEventListener('error', () => { latest = undefined; });
  for (const type of ['hello', 'changed']) {
    events.addEventListener(type, e => {
      const { data } = /** @type {MessageEvent<string>} */ (e);
      for (const tab of tabs) tab.postMessage(data);
      try {
        const { version, boot } = JSON.parse(data);
        latest = { version, boot };
      } catch {
        latest = undefined; // Each tab shows its own warning for an update it can't read.
      }
    });
  }
}

addEventListener('connect', e => {
  const tab = /** @type {MessageEvent} */ (e).ports[0];
  if (!tab) return;
  tabs.add(tab);
  // The only thing a tab says is that it's leaving.
  tab.onmessage = () => {
    tabs.delete(tab);
    tab.close();
    if (tabs.size) return;
    events?.close();
    events = undefined;
    latest = undefined;
  };
  if (!events || events.readyState === EventSource.CLOSED) listen();
  // A tab joining late gets a hello of its own, as it may have loaded just before the last change.
  else if (latest) tab.postMessage(JSON.stringify(latest));
});

export {};
