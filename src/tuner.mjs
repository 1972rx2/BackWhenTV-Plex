import {escapeXml} from './guide.mjs';

// HDHomeRun device IDs use a nibble checksum.
export function deviceId(prefix = '1B7A23C') {
  if (!/^[0-9a-f]{7}$/i.test(prefix)) throw new Error('Device ID prefix must be seven hex digits');
  const table = [10,5,15,6,7,12,1,11,9,2,8,13,4,3,14,0];
  let check = 0;
  for (let i = 0; i < 7; i++) {
    const n = parseInt(prefix[i], 16);
    check ^= i % 2 === 0 ? table[n] : n;
  }
  return (prefix + check.toString(16)).toUpperCase();
}

export function discovery(base, tuners, id) {
  return {
    FriendlyName: 'BackWhenTV Plex Bridge', Manufacturer: 'BackWhenTV Bridge',
    ModelNumber: 'HDHR3-US', FirmwareName: 'hdhomerun3_atsc',
    FirmwareVersion: '20260101', DeviceID: id, DeviceAuth: 'backwhentv',
    BaseURL: base, LineupURL: base + '/lineup.json', TunerCount: tuners
  };
}

export function lineup(channels, base) {
  return channels.map(c => ({
    GuideNumber: String(c.num), GuideName: c.name,
    URL: base + '/auto/v' + c.num
  }));
}

export function deviceXml(base, id) {
  return '<?xml version="1.0" encoding="UTF-8"?>' +
    '<root xmlns="urn:schemas-upnp-org:device-1-0"><specVersion><major>1</major><minor>0</minor></specVersion>' +
    '<device><deviceType>urn:schemas-upnp-org:device:MediaServer:1</deviceType>' +
    '<friendlyName>BackWhenTV Plex Bridge</friendlyName><manufacturer>BackWhenTV Bridge</manufacturer>' +
    '<modelName>HDHomeRun</modelName><modelNumber>HDHR3-US</modelNumber>' +
    '<serialNumber>' + escapeXml(id) + '</serialNumber><UDN>uuid:' + escapeXml(id) +
    '</UDN><presentationURL>' + escapeXml(base) + '</presentationURL></device></root>';
}
