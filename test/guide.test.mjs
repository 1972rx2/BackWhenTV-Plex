import test from 'node:test';
import assert from 'node:assert/strict';
import {atTime, escapeXml, normalize, programmes, timestamp, xmltv} from '../src/guide.mjs';
import {deviceId, discovery, lineup} from '../src/tuner.mjs';
import {ffmpegArgs} from '../src/stream.mjs';

const channels = [{id:'one', num:3, name:'A & B', kind:'ia'}, {id:'board', num:1, kind:'board'}];
const schedules = {one:{items:[
  {s:100,e:200,t:'Show <1>'}, {s:200,e:230,t:'Ad',a:1}, {s:230,e:300,t:'Next'}
]}};

test('normalizes channels and rejects invalid data', () => {
  assert.equal(normalize({channels}, {schedules}).channels.length, 1);
  assert.throws(() => normalize({channels:[]}, {schedules}));
  assert.throws(() => normalize({}, {}));
});
test('clock boundaries, commercial merging and XML escaping', () => {
  assert.equal(atTime(schedules.one, 200).a, 1);
  assert.equal(atTime(schedules.one, 300), undefined);
  assert.equal(programmes(schedules.one)[0].e, 230);
  assert.equal(timestamp(0), '19700101000000 +0000');
  assert.equal(escapeXml('a\u0000<&'), 'a&lt;&amp;');
  const guide = xmltv({channels:[channels[0]], schedules}, 150);
  assert.match(guide, /channel id="3"/);
  assert.match(guide, /Show &lt;1&gt;/);
  assert.match(guide, /stop="19700101000350 \+0000"/);
});
test('tuner URLs and guide channel numbers agree', () => {
  const id = deviceId();
  assert.match(id, /^[0-9A-F]{8}$/);
  assert.throws(() => deviceId('invalid'));
  assert.equal(discovery('http://host:8099', 4, id).LineupURL, 'http://host:8099/lineup.json');
  assert.deepEqual(lineup([channels[0]], 'http://host:8099')[0],
    {GuideNumber:'3', GuideName:'A & B', URL:'http://host:8099/auto/v3'});
});
test('seek and duration follow the broadcast clock, audio gets video', () => {
  const args = ffmpegArgs({s:100,e:200}, 'https://example.org/a.mp3', 125, 5);
  assert.equal(args[args.indexOf('-ss') + 1], '25.000');
  assert.equal(args[args.indexOf('-t') + 1], '75.000');
  assert.ok(args.includes('color=c=black:s=640x360:r=25'));
  assert.ok(!ffmpegArgs({s:100,e:200}, 'https://example.org/a.mp4', 125, 5).includes('lavfi'));
});
