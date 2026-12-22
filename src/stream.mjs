import {spawn} from 'node:child_process';
import {atTime} from './guide.mjs';

export function ffmpegArgs(item, url, now, elapsed) {
  const offset = Math.max(0, now - item.s);
  const remaining = Math.max(0.05, item.e - now);
  const audioOnly = /\.(mp3|m4a|aac|wav|flac|ogg|opus)(?:$|\?)/i.test(new URL(url).pathname + new URL(url).search);
  const args = ['-hide_banner','-loglevel','error','-nostdin',
    '-re','-ss',String(offset.toFixed(3)),
    '-rw_timeout','15000000','-protocol_whitelist','http,https,tcp,tls,crypto,httpproxy',
    '-i',url];
  if (audioOnly) args.push('-f','lavfi','-i','color=c=black:s=640x360:r=25');
  args.push('-t',String(remaining.toFixed(3)));
  if (audioOnly) args.push('-map','1:v:0','-map','0:a:0');
  else args.push('-map','0:v:0','-map','0:a:0?');
  args.push('-vf','scale=trunc(iw/2)*2:trunc(ih/2)*2',
    '-c:v','libx264','-preset','veryfast','-tune','zerolatency','-pix_fmt','yuv420p',
    '-c:a','aac','-b:a','128k','-ar','48000',
    '-output_ts_offset',String(elapsed.toFixed(3)),
    '-mpegts_flags','+resend_headers+initial_discontinuity','-f','mpegts','pipe:1');
  return args;
}

function sourceFor(item, attempt) {
  const candidates = attempt % 2 ? [item.f, item.u] : [item.u, item.f];
  for (const candidate of candidates) {
    try {
      const url = new URL(candidate);
      if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.href;
    } catch {}
  }
  return null;
}

export async function streamChannel({id, response, getState, ffmpeg, log = console.error}) {
  let child, closed = false;
  const started = Date.now();
  const stop = () => { closed = true; child?.kill(); };
  response.on('close', stop);
  response.writeHead(200, {'Content-Type':'video/mp2t', 'Cache-Control':'no-store', 'Connection':'close'});
  let lastStart, attempts = 0;
  try {
    while (!closed) {
      const state = await getState();
      const now = Date.now() / 1000;
      const item = atTime(state.schedules[id], now);
      if (!item) break;
      if (item.s !== lastStart) { lastStart = item.s; attempts = 0; }
      if (attempts >= 3) break;
      const url = sourceFor(item, attempts++);
      if (!url) break;
      const args = ffmpegArgs(item, url, now, (Date.now() - started) / 1000);
      const result = await new Promise(resolve => {
        child = spawn(ffmpeg, args, {stdio:['ignore','pipe','pipe']});
        let bytes = 0;
        child.on('error', err => { log('FFmpeg start failed: ' + err.message); });
        child.stderr.on('data', chunk => log('FFmpeg: ' + chunk.toString().trim().slice(0, 500)));
        child.stdout.on('data', chunk => { bytes += chunk.length; });
        child.stdout.pipe(response, {end:false});
        child.on('close', code => resolve({code, bytes}));
      });
      if (closed) break;
      if (Date.now() / 1000 < item.e - 1.5) {
        log('Stream ended early for channel ' + id + ' (exit ' + result.code + ')');
        await new Promise(resolve => setTimeout(resolve, 1000));
      } else {
        // Avoid reopening the same entry if FFmpeg finishes slightly early.
        const delay = Math.max(0, item.e * 1000 - Date.now());
        if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  } catch (err) { log('Stream ended: ' + err.message); }
  finally {
    child?.kill();
    response.off('close', stop);
    if (!response.destroyed) response.end();
  }
}
