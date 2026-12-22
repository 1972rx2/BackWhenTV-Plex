import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {createBridge} from '../src/server.mjs';

test('HTTP tuner and XMLTV use the same cached upstream snapshot', async () => {
  let calls = 0;
  const now = Math.floor(Date.now()/1000);
  const upstream = http.createServer((req,res) => {
    calls++;
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify(req.url === '/api/lineup' ?
      {channels:[{id:'x',num:12,name:'Test & TV',kind:'ia'}]} :
      {schedules:{x:{items:[{s:now-30,e:now+120,t:'Test',u:'https://example.org/test.mp4'}]}}}));
  }).listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  const {server} = createBridge({upstream:'http://127.0.0.1:' + upstream.address().port});
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const discover = await (await fetch(base + '/discover.json')).json();
    assert.equal(discover.BaseURL, base);
    assert.equal(discover.TunerCount, 4);
    const [list, guide] = await Promise.all([
      fetch(base + '/lineup.json').then(r => r.json()),
      fetch(base + '/guide.xml').then(r => r.text())
    ]);
    assert.equal(list[0].URL, base + '/auto/v12');
    assert.match(guide, /channel="12"/);
    assert.match(guide, /Test &amp; TV/);
    assert.equal(calls, 2);
    assert.equal((await fetch(list[0].URL, {method:'HEAD'})).status, 200);
    assert.equal((await fetch(base + '/auto/v99')).status, 404);
    assert.match(await (await fetch(base + '/playlist.m3u')).text(), /tvg-id="12"/);
    assert.equal((await fetch(base + '/lineup.post?scan=start', {method:'POST'})).status, 200);
  } finally {
    server.closeAllConnections(); upstream.closeAllConnections();
    await Promise.all([new Promise(r => server.close(r)), new Promise(r => upstream.close(r))]);
  }
});
