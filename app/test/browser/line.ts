// The line between the browser and the app, as a proxy in the middle has it, so a test can cut it.
import { createServer, request as ask, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

/** Where the answer of a change stops: before its first byte, or after its headers, when the cookie has already arrived. */
export type Cut = "before" | "after the headers";

export type Line = {
  port: number;
  /** The answers of the changes get lost. The app has already done what it was asked. With `times` the next ones arrive again. */
  cut: (where: Cut, times?: number) => void;
  /** Nothing arrives at the app, until `mend`. */
  drop: () => void;
  mend: () => void;
  /** How many changes have arrived at the app. The browser can send one again by itself. */
  changes: () => number;
  close: () => Promise<void>;
};

export async function openLine(app: number): Promise<Line> {
  let cut: { where: Cut; times: number } | null = null;
  let dropped = false;
  let changes = 0;

  const pass = (from: IncomingMessage, to: ServerResponse) => {
    if (dropped) return void from.socket.destroy();
    const { method, url: path, headers } = from;
    const change = method === "POST";
    if (change) changes++;
    const asked = ask({ host: "127.0.0.1", port: app, method, path, headers }, (answer) => {
      const lost = change && cut ? cut.where : null;
      if (lost && cut && --cut.times <= 0) cut = null;
      if (lost === "before") {
        answer.resume(); // the app has to end its work
        return void from.socket.destroy();
      }
      to.writeHead(answer.statusCode!, answer.headers);
      if (lost === null) {
        answer.on("error", () => from.socket.destroy()); // the app has cut the answer in the middle, and `pipe` does not say it
        return void answer.pipe(to);
      }
      to.flushHeaders();
      answer.resume();
      setTimeout(() => from.socket.destroy(), 50);
    });
    asked.on("error", () => from.socket.destroy());
    to.on("close", () => { if (!change) asked.destroy(); });
    from.pipe(asked);
  };

  const server = createServer(pass);
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  return {
    port: (server.address() as AddressInfo).port,
    cut: (where, times = Infinity) => { cut = { where, times }; },
    drop: () => { dropped = true; server.closeAllConnections(); },
    mend: () => { dropped = false; cut = null; },
    changes: () => changes,
    close: () => new Promise((done) => { server.close(() => done()); server.closeAllConnections(); }),
  };
}
