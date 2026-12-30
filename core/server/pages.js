/* The pages of PL0T that are open. A page only leaves when it says goodbye: a lost connection is not a closed window (a sleeping laptop, a slow project).
   Panels in windows of their own close with the main one, so its goodbye counts for all: one that crashed never says its own. */
import { WAIT } from '../config.js';

export class Pages {
  constructor() {
    this.open = new Set();
    this.listening = new Set(); // the connections that news goes to
    this.newest = ''; // names start with the time a page opened, so an older window that finds its way back can be told to close
    this.seen = Date.now(); // when we last heard from any page
    this.flying = 0; // questions that are being answered
    this.coming = Date.now() + WAIT.firstPage; // until then a page is expected to show up
  }

  /* A question came in. Whoever listens for news stays, so that one doesn't count. */
  heard(res, stays) {
    this.seen = Date.now();
    if (stays) return;
    this.flying++;
    res.on('close', () => {
      this.flying--;
      this.seen = Date.now();
    });
  }

  listen(req, res, me) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
    res.write(': hi\n\n');
    this.coming = 0;
    if (this.newest && parseInt(me) < parseInt(this.newest)) {
      res.end(`data: ${JSON.stringify({ type: 'moved', to: this.newest })}\n\n`);
      return;
    }
    if (me) this.open.add(me);
    this.listening.add(res);
    req.on('close', () => {
      this.listening.delete(res);
      this.seen = Date.now();
    });
  }

  send(news) {
    const line = `data: ${JSON.stringify(news)}\n\n`;
    for (const res of this.listening) res.write(line);
  }

  loading() {
    this.coming = Date.now() + WAIT.nextPage;
  }

  leave(me) {
    if (me === this.newest) this.open.clear();
    else this.open.delete(me);
    this.coming = 0;
  }

  only(me) {
    this.newest = me;
    for (const x of this.open) if (x !== me) this.open.delete(x);
  }

  status() {
    return {
      watched: this.listening.size,
      pages: this.open.size,
      loading: this.flying > 0 || Date.now() < this.coming,
      quiet: Date.now() - this.seen,
    };
  }
}
