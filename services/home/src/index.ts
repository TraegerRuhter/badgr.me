import { Alarms } from "./alarms.ts";
import { Boxes } from "./boxes.ts";
import { createServer } from "./server.ts";

const env = process.env;
const dir = env.BADGR_DATA ?? "/data";
const port = Number(env.PORT ?? 8788);
const alarms = await new Alarms(dir, env.BADGR_CONTACT ?? "https://github.com/TraegerRuhter/badgr.me").open();
const srv = createServer({ boxes: new Boxes(dir), alarms, key: env.BADGR_KEY || undefined, origins: (env.BADGR_ORIGINS ?? "").split(",").map((x) => x.trim()).filter(Boolean) });
srv.listen(port, () => console.log(`badgr home on :${port}, ${alarms.waiting} alarms waiting`));

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    srv.close();
    void alarms.close().finally(() => process.exit(0));
  });
}
