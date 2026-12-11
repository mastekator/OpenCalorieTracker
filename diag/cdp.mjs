// Temporary OCT-994 probe: page text first, then the page's accessibility tree, over the WebView DevTools socket.
const [list] = [await (await fetch('http://127.0.0.1:9222/json')).json()];
const page = list.find((t) => t.type === 'page') ?? list[0];
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); };
await new Promise((r) => (ws.onopen = r));
const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const text = await send('Runtime.evaluate', { expression: 'location.href + "\\n" + document.body.innerText', returnByValue: true });
console.log('PAGE TEXT:', JSON.stringify(text.result?.result?.value));
const ax = await send('Accessibility.getFullAXTree');
const names = (ax.result?.nodes ?? []).filter((n) => !n.ignored && n.name?.value).map((n) => `${n.role?.value}:${n.name.value}`);
console.log('PAGE AX NODES:', ax.result?.nodes?.length, JSON.stringify(names.slice(0, 15)));
ws.close();
