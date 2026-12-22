# BackWhenTV Plex Bridge

An unofficial standalone bridge for Plex Live TV & DVR. It exposes BackWhenTV's scheduled channels through an HDHomeRun-style HTTP tuner and publishes a matching XMLTV guide. Each stream begins at the current broadcast offset and follows subsequent schedule entries.

## Requirements

- Plex Media Server with Plex Pass and Live TV & DVR access.
- Docker with Compose, or Node.js 20+ and FFmpeg with libx264 and AAC.
- Network access from Plex Media Server to the bridge and from the bridge to BackWhenTV and its media sources.

## Docker

From this directory, set the address that **Plex Media Server** can reach, then start the service. Replace the example IP with your Docker host's LAN IP.

PowerShell

```powershell
$env:PUBLIC_BASE_URL = "http://192.168.1.20:8099"
docker compose up --build -d
```

On Linux or macOS, use `export PUBLIC_BASE_URL=http://192.168.1.20:8099` before running Compose. The service maps port 8099. Keep the address stable.

## Native

```powershell
$env:PUBLIC_BASE_URL = "http://192.168.1.20:8099"
npm start
```

Use the host's reachable address. If Plex runs directly on the same host, `http://127.0.0.1:8099` works. For a separate container, use a reachable host address or shared network hostname. On Unix, set environment variables with `export`.

## Plex setup

1. Open Plex Web → Settings → your server → Live TV & DVR → Set Up Plex DVR.
2. If the tuner is absent, choose the manual device entry and enter the bridge's address, for example `http://192.168.1.20:8099`. Automatic network discovery is not implemented.
3. Choose the XMLTV guide option during setup and enter `http://192.168.1.20:8099/guide.xml`. Select a language and name.
4. Review channel mappings and enable the channels you want. Open the guide and play a channel.
5. Set the guide refresh interval to the shortest available interval, ideally hourly. The upstream schedule is requested with a six-hour window. Longer Plex refresh intervals can leave gaps. Existing DVR configurations may require a new setup to switch guide sources. Review Plex's instructions before changing an existing DVR.

The bridge serves `/discover.json`, `/lineup.json`, `/lineup_status.json`, `/guide.xml`, `/playlist.m3u` and `/health`. A tuner stream is available at `/auto/v<channel-number>`.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `PUBLIC_BASE_URL` | Request host | HTTP(S) origin used in tuner URLs. Set it to the address reachable by Plex. |
| `PORT` | 8099 | Native HTTP port. Update Compose mappings if changing the container port. |
| `HOST` | 0.0.0.0 | Listen address. |
| `TUNERS` | 4 | Maximum simultaneous streams, from 1 to 32. Each stream uses an FFmpeg process. |
| `DEVICE_ID_PREFIX` | 1B7A23C | Seven hexadecimal digits used to generate a stable device ID. Choose a distinct prefix for each instance before adding it to Plex. |
| `FFMPEG_PATH` | ffmpeg | FFmpeg executable path for native use. |
| `UPSTREAM_BASE_URL` | https://www.backwhentv.com | Upstream origin, primarily for testing. |

The service has no authentication. Restrict access to a trusted LAN using firewall rules. Do not expose it directly to the internet. Video and audio are transcoded per viewer, so start with a low tuner count on slower hardware. Use streams you are authorized to access.

## Scheduling and limitations

The bridge reads the public `/api/lineup` and `/api/schedules?pods=1&hours=6` endpoints. It selects scheduled `ia` channels and excludes the rendered board and weather screens. Commercial slots contiguous with a programme are included in its guide duration. Playback still follows the individual slots. The cached snapshot refreshes on demand after five minutes and may be used for up to 30 minutes after a failed refresh. A missing current slot returns 503.

FFmpeg seeks to the current slot, outputs H.264/AAC MPEG-TS and starts the next slot when the clock advances. Audio files get a black video track. Startup, remote seeking, unavailable sources and transcoder speed can cause delays or interruptions. The bridge retries early failures up to three times per slot, alternating the supplied source and fallback URLs when available. Plex may buffer across transitions. Public endpoints can change, and Plex's support for emulated tuners can change with server updates.

## Tests

```sh
npm test
```

For the synthetic FFmpeg video-to-audio transition test, install FFmpeg and FFprobe and set `RUN_FFMPEG_TESTS=1` before running the tests. PowerShell users can set `$env:RUN_FFMPEG_TESTS="1"`. Set `FFPROBE_PATH` if needed.

Run `node scripts/live-check.mjs` to query the public endpoints and sample one live stream for 12 seconds. This requires network access, FFmpeg and FFprobe.

The initial live check returned 177 channels and 9,503 guide entries and verified H.264/AAC output. Unit tests, HTTP tests and the synthetic transition test passed. A real Plex Media Server was unavailable for end-to-end validation, so tuner acceptance and guide display still need verification in Plex.

## References

- [Existing Jellyfin bridge](https://github.com/1972rx2/JellyfinBackWhenTV), which identified the public schedule interface and clock-based playback approach.
- [SiliconDust HTTP development guide](https://info.hdhomerun.com/info/http_api).
- [Plex XMLTV setup](https://support.plex.tv/articles/using-an-xmltv-guide/).
- [Plex supported DVR tuners](https://support.plex.tv/articles/225877427-supported-dvr-tuners-and-antennas/).

This project is independent of Plex, SiliconDust and BackWhenTV.
