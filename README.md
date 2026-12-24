# BackWhenTV Plex Bridge

An unofficial Docker bridge for Plex Live TV & DVR. It exposes BackWhenTV's scheduled channels as an HDHomeRun-style tuner and provides a matching XMLTV guide.

## Install on Unraid

Use the Unraid Docker page to add the public image:

1. Open **Docker** and click **Add Container**.
2. Set **Name** to `BackWhenTV-Plex`.
3. Set **Repository** to `ghcr.io/1972rx2/backwhentv-plex:latest`.
4. Set **Network Type** to **Bridge**.
5. Add a port mapping:
   - **Container Port:** `8099`
   - **Host Port:** `8099`
   - **Connection Type:** `TCP`
6. Add a variable:
   - **Name:** `Public Base URL`
   - **Key:** `PUBLIC_BASE_URL`
   - **Value:** `http://YOUR_UNRAID_IP:8099`

   Replace `YOUR_UNRAID_IP` with the stable LAN address of your Unraid server. Plex must be able to reach this address; do not use `localhost`.
7. Click **Apply** and wait for Unraid to finish pulling the image and start the container. Enable **Autostart** on the Docker page.
8. Check the bridge in a browser at `http://YOUR_UNRAID_IP:8099/health`. A healthy response includes `"status":"ok"` and a channel count.

The default device ID is suitable for one bridge. If you run multiple copies at the same time, add a `DEVICE_ID_PREFIX` variable with a different seven-character hexadecimal value for each copy.

## Add the tuner and XMLTV guide in Plex

1. In Plex Web, open **Settings → Server Name → Live TV & DVR** and click **Set Up Plex Tuner**. Select your Plex server if it has a different name.
2. Click **Don't see your HDHomeRun device? Enter its network address manually**.
3. Enter `http://YOUR_UNRAID_IP:8099` and click **Connect**.
4. When Plex lists the devices, click **Setup Device** on **BackWhenTV Plex Bridge**. If Plex also found a physical HDHomeRun, leave that card alone unless you are setting it up separately.
5. Click **Have an XMLTV guide on your server? Click here to use it.**
6. Keep **Language** set to **English**. In **XMLTV Guide**, enter `http://YOUR_UNRAID_IP:8099/guide.xml`. Give it a title such as **BackWhenTV Guide**, then click **Continue**.
7. Review the channel mapping. Plex should match the bridge channels to the XMLTV entries. Keep the channels you want enabled, then click **Continue**.
8. Finish setup and wait for Plex to download the guide data. The DVR page shows **Refresh Guide** when the initial import is done. Open **Live TV** to view the guide and play a channel.

The bridge can coexist with a physical HDHomeRun as a separate Plex tuner. The physical tuner is not changed by this setup.

## Add the bridge to Jellyfin

Jellyfin's built-in M3U tuner and XMLTV provider work with this bridge. A custom Jellyfin plugin is not required.

1. In Jellyfin, open **Dashboard → Live TV → Tuner Devices → Add Tuner Device**.
2. Set **Tuner type** to **M3U Tuner**.
3. Set **File or URL** to `http://YOUR_UNRAID_IP:8099/playlist.m3u`. Set **Simultaneous stream limit** to the number of streams you want Jellyfin to use (for example, `4`), then click **Save**.
4. Under **TV Guide Data Providers**, click **Add Provider → XMLTV**.
5. Set **File or URL** to `http://YOUR_UNRAID_IP:8099/guide.xml`. Keep **Enable for all tuner devices** checked to share this guide across tuners, or select the BackWhenTV M3U tuner if you only want it on that tuner. Click **Save**.
6. Click **Refresh Guide Data** and wait for the import to finish.
7. Open the XMLTV provider's menu and choose **Map Channels** to review the matches. This bridge uses matching channel IDs in its M3U and XMLTV files, so Jellyfin can match the channels automatically. During setup, Jellyfin matched all 177 bridge channels. If any are unmatched, select the corresponding XMLTV entry manually.
8. Open **Live TV** and try a channel.

Use the Unraid server's LAN address in both URLs so Jellyfin can reach the bridge. Do not use `localhost` unless Jellyfin and the bridge share the same network namespace.

## Docker Compose

For a regular Docker host, set `PUBLIC_BASE_URL` to that host's stable LAN address in a `.env` file next to `compose.yaml`:

```env
PUBLIC_BASE_URL=http://192.168.1.20:8099
```

Then start the service from this repository:

```sh
docker compose up --build -d
```

Replace the example address with the address Plex can reach. Port `8099` must be published to the host.

## Endpoints

- `/health` — bridge status and loaded channel count
- `/lineup.json` — HDHomeRun-style channel list
- `/guide.xml` — XMLTV guide for Plex
- `/playlist.m3u` — IPTV playlist
- `/auto/v<channel-number>` — tuner stream for a channel

If Plex cannot load the lineup or guide, check that the Unraid container is running, that port 8099 is published, and that Plex can open both the health URL and `/guide.xml` from the server's LAN.

## Notes

The bridge has no authentication. Keep it on a trusted LAN and do not expose it directly to the internet. Each active stream uses FFmpeg to transcode the current scheduled item and follow the schedule.

This project is independent of Plex, SiliconDust and BackWhenTV.

## References

- [Plex XMLTV guide setup](https://support.plex.tv/articles/using-an-xmltv-guide/)
- [Plex supported tuners](https://support.plex.tv/articles/225877427-supported-dvr-tuners-and-antennas/)
- [HDHomeRun HTTP API](https://info.hdhomerun.com/info/http_api)
- [Jellyfin Live TV setup](https://jellyfin.org/docs/general/server/live-tv/setup-guide/)
- [Jellyfin BackWhenTV bridge](https://github.com/1972rx2/JellyfinBackWhenTV)
