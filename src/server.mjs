import http from 'node:http';
import {pathToFileURL} from 'node:url';
import {normalize, atTime, xmltv, escapeXml} from './guide.mjs';
import {deviceId, discovery, lineup, deviceXml} from './tuner.mjs';
import {streamChannel} from './stream.mjs';

export function createBridge(options = {}) {
  const upstream = options.upstream || process.env.UPSTREAM_BASE_URL || 'https://www.backwhentv.com';
  const configuredBase = options.publicBase || process.env.PUBLIC_BASE_URL;
  const tuners = Number(options.tuners || process.env.TUNERS || 4);
  if (!Number.isInteger(tuners) || tuners < 1 || tuners > 32) throw new Error('TUNERS must be 1–32');
  const id = deviceId(options.idPrefix || process.env.DEVICE_ID_PREFIX || '1B7A23C');
  const ffmpeg = options.ffmpeg || process.env.FFMPEG_PATH || 'ffmpeg';
  let snapshot, pending, fetchedAt = 0, active = 0;

  async function fetchJson(path) {
    const response = await fetch(upstream.replace(/\/$/, '') + path, {signal:AbortSignal.timeout(30000)});
    if (!response.ok) throw new Error('Upstream HTTP ' + response.status);
    return response.json();
  }
  async function getState() {
    if (snapshot && Date.now() - fetchedAt < 5 * 60000) return snapshot;
    if (!pending) pending = (async () => {
      const [channels, schedules] = await Promise.all([
        fetchJson('/api/lineup'), fetchJson('/api/schedules?pods=1&hours=6')
      ]);
      snapshot = normalize(channels, schedules);
      fetchedAt = Date.now();
      return snapshot;
    })().finally(() => { pending = undefined; });
    try { return await pending; }
    catch (err) {
      if (snapshot && Date.now() - fetchedAt < 30 * 60000) return snapshot;
      throw err;
    }
  }
  function baseFor(req) {
    if (configuredBase) {
      const url = new URL(configuredBase);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash) throw new Error('PUBLIC_BASE_URL must be an HTTP(S) origin');
      return url.origin;
    }
    if (!/^[a-zA-Z0-9.\-\[\]:]+$/.test(req.headers.host || '')) throw new Error('Invalid Host');
    return 'http://' + req.headers.host;
  }
  const server = http.createServer(async (req, res) => {
    const send = (status, type, body) => {
      res.writeHead(status, {'Content-Type':type, 'Cache-Control':'no-store'});
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    const json = (value, status = 200) => send(status, 'application/json', JSON.stringify(value));
    try {
      const url = new URL(req.url, 'http://localhost');
      const path = url.pathname;
      if (req.method === 'POST' && path === '/lineup.post' && ['start','abort'].includes(url.searchParams.get('scan'))) return json({Result:'OK'});
      if (!['GET','HEAD'].includes(req.method)) return send(405, 'text/plain', 'Method not allowed');
      if (path === '/health') return json({status:'ok', channels:snapshot?.channels.length || 0, active, fetchedAt});
      if (path === '/discover.json') return json(discovery(baseFor(req), tuners, id));
      if (path === '/device.xml' || path === '/dri/device.xml') return send(200, 'application/xml', deviceXml(baseFor(req), id));
      if (path === '/lineup_status.json') return json({ScanInProgress:0, ScanPossible:1, Source:'Cable', SourceList:['Cable']});
      if (['/lineup.json','/lineup.xml','/guide.xml','/playlist.m3u','/lineup.m3u'].includes(path)) {
        const state = await getState();
        const base = baseFor(req);
        if (path === '/lineup.json') return json(lineup(state.channels, base));
        if (path === '/guide.xml') return send(200, 'application/xml; charset=utf-8', xmltv(state, Date.now()/1000));
        if (path === '/lineup.xml') {
          const entries = lineup(state.channels, base).map(c => '<Program><GuideNumber>' + c.GuideNumber +
            '</GuideNumber><GuideName>' + escapeXml(c.GuideName) + '</GuideName><URL>' + escapeXml(c.URL) + '</URL></Program>');
          return send(200, 'application/xml', '<?xml version="1.0" encoding="UTF-8"?><Lineup>' + entries.join('') + '</Lineup>');
        }
        const clean = s => String(s).replace(/[\r\n"]/g, ' ');
        return send(200, 'audio/x-mpegurl', '#EXTM3U\n' + state.channels.map(c =>
          '#EXTINF:-1 tvg-id="' + c.num + '" tvg-name="' + clean(c.name) + '",' + clean(c.name) +
          '\n' + base + '/auto/v' + c.num + '\n').join(''));
      }
      const match = /^\/auto\/v(\d+)$/.exec(path);
      if (match) {
        const state = await getState();
        const channel = state.channels.find(c => c.num === Number(match[1]));
        if (!channel) return send(404, 'text/plain', 'Unknown channel');
        if (!atTime(state.schedules[channel.id], Date.now()/1000)) return send(503, 'text/plain', 'No current programme');
        if (req.method === 'HEAD') return send(200, 'video/mp2t', '');
        if (active >= tuners) return send(503, 'text/plain', 'All tuners in use');
        const duration = Number(url.searchParams.get('duration'));
        const timer = Number.isFinite(duration) && duration > 0 && duration <= 86400
          ? setTimeout(() => res.end(), duration * 1000) : undefined;
        active++;
        try { await streamChannel({id:channel.id, response:res, getState, ffmpeg}); }
        finally { clearTimeout(timer); active--; }
        return;
      }
      return send(404, 'text/plain', 'Not found');
    } catch (err) {
      console.error(err.message);
      if (!res.headersSent) send(503, 'text/plain', 'Bridge unavailable');
      else res.end();
    }
  });
  return {server, getState};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const {server, getState} = createBridge();
  const port = Number(process.env.PORT || 8099);
  server.listen(port, process.env.HOST || '0.0.0.0', () => {
    console.log('BackWhenTV Plex bridge listening on port ' + port);
    getState().catch(err => console.error('Initial refresh failed: ' + err.message));
  });
}
