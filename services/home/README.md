# badgr.me home

A small server for three jobs the browser can't do alone. It has no dependencies and no database.

- **Ring when the page is closed.** The app sends its next alarms, each sealed for that one browser. At
  the right minute the server passes it to the browser's push service. It never sees a title.
- **Move.** A sealed parcel waits here, in memory, while you type its code on your other device.
- **Sync.** One sealed file per vault. The server checks the version number so two devices can't
  overwrite each other, and can't open the file.

## Run it

```bash
node services/home/src/index.ts
```

Node 24 runs the TypeScript directly. In a container, mount this folder read-only and one volume for data.

| Variable | Default | |
| --- | --- | --- |
| `PORT` | `8788` | |
| `BADGR_DATA` | `/data` | Where it keeps its keys, alarms and boxes. Back this up. |
| `BADGR_KEY` | none | If set, the app must send it (Settings → Home server password) |
| `BADGR_ORIGINS` | none | Other sites whose pages may use it, separated by commas |
| `BADGR_CONTACT` | a placeholder | A web address or `mailto:` sent to the push services with every alarm, in case they need to reach you. Set your own if you want them to. |

Put it behind HTTPS at `/api` on the same address as the app and the app finds it by itself. With Caddy:

```
handle_path /api/* {
	reverse_proxy badgr-home:8788
}
```

It must be able to reach the browsers' push services: `web.push.apple.com`, `fcm.googleapis.com` and
`updates.push.services.mozilla.com`. It refuses to send anywhere else, so it can't be used to
poke around your network.

**Without `BADGR_KEY`, anyone who can reach it can use it.** Set one unless it is only on a private network.

## Routes

| | |
| --- | --- |
| `GET /healthz` | Is it up |
| `GET /hello` | Public push key, and which vaults exist |
| `GET`, `PUT /<vault>/current` | The sealed file, with `If-Match` / `If-None-Match` |
| `PUT /push` | Replace this browser's queue of alarms |
| `DELETE /push` | Forget this browser |
| `GET`, `PUT`, `DELETE /move/<2 letters>` | A sealed parcel on its way to another device. In memory, gone within the hour |
