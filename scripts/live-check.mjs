import {createBridge} from '../src/server.mjs';
import {atTime} from '../src/guide.mjs';
import {once} from 'node:events';
import {mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

const {server, getState} = createBridge();
const dir = mkdtempSync(join(tmpdir(), 'bwtv-live-'));
try {
  const state = await getState();
  const channel = state.channels.find(c => {
    const item = atTime(state.schedules[c.id], Date.now()/1000);
    return item?.u && /\.mp4(?:\?|$)/i.test(item.u);
  });
  if (!channel) throw new Error('No currently scheduled MP4 channel');
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const list = await (await fetch(base + '/lineup.json')).json();
  const guide = await (await fetch(base + '/guide.xml')).text();
  console.log('Channels:', list.length, 'Guide programmes:', (guide.match(/<programme /g) || []).length);
  console.log('Testing channel:', channel.num, channel.name);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  const chunks = [];
  try {
    const response = await fetch(base + '/auto/v' + channel.num, {signal:controller.signal});
    if (!response.ok) throw new Error('Stream HTTP ' + response.status);
    for await (const chunk of response.body) chunks.push(chunk);
  } catch (err) {
    if (!controller.signal.aborted) throw err;
  } finally { clearTimeout(timer); controller.abort(); }
  const bytes = Buffer.concat(chunks);
  console.log('Stream bytes:', bytes.length);
  if (!bytes.length) throw new Error('No stream data received');
  const file = join(dir, 'sample.ts');
  writeFileSync(file, bytes);
  const probe = spawnSync(process.env.FFPROBE_PATH || 'ffprobe',
    ['-v','error','-show_entries','stream=codec_name','-of','json',file], {encoding:'utf8'});
  if (probe.status !== 0) throw new Error(probe.error?.message || probe.stderr || 'ffprobe failed');
  console.log('Codecs:', JSON.parse(probe.stdout).streams.map(s => s.codec_name).join(', '));
} finally {
  server.closeAllConnections();
  server.close();
  rmSync(dir, {recursive:true, force:true});
}
