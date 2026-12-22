import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createBridge} from '../src/server.mjs';

test('FFmpeg streams a clock-aligned transition over HTTP', {
  skip: process.env.RUN_FFMPEG_TESTS !== '1', timeout: 45000
}, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bwtv-test-'));
  const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
  const probe = process.env.FFPROBE_PATH || 'ffprobe';
  const servers = [];
  try {
    const video = join(dir, 'video.mp4'), audio = join(dir, 'audio.mp3');
    function run(args) {
      const result = spawnSync(ffmpeg, ['-hide_banner','-loglevel','error','-y', ...args], {encoding:'utf8', timeout:15000});
      assert.equal(result.status, 0, result.error?.message || result.stderr);
    }
    run(['-f','lavfi','-i','testsrc2=size=320x180:rate=25','-f','lavfi','-i','sine=frequency=440',
      '-t','12','-c:v','libx264','-preset','ultrafast','-c:a','aac',video]);
    run(['-f','lavfi','-i','sine=frequency=880','-t','12','-c:a','libmp3lame',audio]);
    const seen = new Set();
    let base, start;
    const upstream = http.createServer((req,res) => {
      if (req.url === '/api/lineup') return res.end(JSON.stringify({channels:[{id:'x',num:3,name:'Test',kind:'ia'}]}));
      if (req.url.startsWith('/api/schedules')) return res.end(JSON.stringify({schedules:{x:{items:[
        {s:start-1,e:start+3,t:'Video',u:base+'/video.mp4'},
        {s:start+3,e:start+9,t:'Audio',u:base+'/audio.mp3'}
      ]}}}));
      const file = req.url === '/video.mp4' ? video : req.url === '/audio.mp3' ? audio : null;
      if (!file) { res.writeHead(404); return res.end(); }
      seen.add(req.url);
      const bytes = readFileSync(file);
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
      if (range) {
        const from = Number(range[1]), to = range[2] ? Number(range[2]) : bytes.length-1;
        res.writeHead(206, {'Content-Range': 'bytes '+from+'-'+to+'/'+bytes.length,
          'Content-Length':to-from+1, 'Accept-Ranges':'bytes'});
        return res.end(bytes.subarray(from,to+1));
      }
      res.writeHead(200, {'Content-Length':bytes.length, 'Accept-Ranges':'bytes'});
      res.end(bytes);
    }).listen(0,'127.0.0.1');
    servers.push(upstream);
    await once(upstream,'listening');
    base = 'http://127.0.0.1:' + upstream.address().port;
    start = Math.floor(Date.now()/1000);
    const {server} = createBridge({upstream:base, ffmpeg});
    servers.push(server);
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    const chunks = [];
    try {
      const response = await fetch('http://127.0.0.1:' + server.address().port + '/auto/v3', {signal:controller.signal});
      assert.equal(response.status, 200);
      for await (const chunk of response.body) chunks.push(chunk);
    } catch (err) {
      if (!controller.signal.aborted) throw err;
    } finally { clearTimeout(timer); controller.abort(); }
    assert.ok(seen.has('/video.mp4'));
    assert.ok(seen.has('/audio.mp3'), 'second scheduled item was requested');
    const ts = join(dir,'capture.ts');
    writeFileSync(ts, Buffer.concat(chunks));
    const result = spawnSync(probe, ['-v','error','-show_entries','stream=codec_name','-of','json',ts], {encoding:'utf8'});
    assert.equal(result.status, 0, result.stderr);
    const codecs = JSON.parse(result.stdout).streams.map(s => s.codec_name);
    assert.ok(codecs.includes('h264'));
    assert.ok(codecs.includes('aac'));
  } finally {
    for (const server of servers) { server.closeAllConnections(); server.close(); }
    rmSync(dir, {recursive:true, force:true});
  }
});
