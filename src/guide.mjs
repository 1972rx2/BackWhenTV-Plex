export const escapeXml = value => String(value ?? '')
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;'}[c]));

export function timestamp(seconds) {
  return new Date(seconds * 1000).toISOString().replace(/[-:]/g, '').replace('T', '').replace(/\.\d{3}Z$/, ' +0000');
}

export function itemsFor(schedule) {
  return (Array.isArray(schedule?.items) ? schedule.items : [])
    .filter(i => Number.isFinite(i.s) && Number.isFinite(i.e) && i.e > i.s)
    .sort((a,b) => a.s - b.s);
}

export function atTime(schedule, now) {
  return itemsFor(schedule).find(i => i.s <= now && now < i.e);
}

export function programmes(schedule) {
  const result = [];
  for (const item of itemsFor(schedule)) {
    const previous = result.at(-1);
    if (item.a && previous && !previous.a && previous.e === item.s) previous.e = item.e;
    else result.push({...item, t: item.a ? 'Commercial break' : item.t});
  }
  return result;
}

export function normalize(lineup, schedule) {
  if (!Array.isArray(lineup?.channels) || !schedule?.schedules) throw new Error('Invalid upstream response');
  const numbers = new Set(), ids = new Set();
  const channels = lineup.channels.filter(c => {
    if (c.kind !== 'ia' || typeof c.id !== 'string' || !Number.isSafeInteger(c.num) || c.num < 1 ||
      numbers.has(c.num) || ids.has(c.id) || !itemsFor(schedule.schedules[c.id]).length) return false;
    numbers.add(c.num); ids.add(c.id); return true;
  }).sort((a,b) => a.num - b.num);
  if (!channels.length) throw new Error('No scheduled video channels');
  return {channels, schedules: schedule.schedules};
}

export function xmltv({channels, schedules}, now) {
  const parts = ['<?xml version="1.0" encoding="UTF-8"?>', '<tv generator-info-name="BackWhenTV Plex Bridge">'];
  for (const c of channels) parts.push(`<channel id="${c.num}"><display-name>${escapeXml(c.name)}</display-name><display-name>${c.num}</display-name></channel>`);
  for (const c of channels) for (const i of programmes(schedules[c.id])) {
    if (i.e <= now) continue;
    parts.push(`<programme start="${timestamp(i.s)}" stop="${timestamp(i.e)}" channel="${c.num}"><title>${escapeXml(i.t || c.name)}</title><category>Television</category></programme>`);
  }
  return parts.join('\n') + '\n</tv>\n';
}
