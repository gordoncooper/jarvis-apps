// A screen without a socket. What the room sends waits here until the page asks for it, and the page
// asks again as soon as it has an answer. The room can't tell it from any other screen, so what it's
// sent is decided where everything is: in views.ts.
import type { Screen } from './room'

/** How long a page may wait for news before it's told there is none. Well inside the time a silent
 *  screen is given up in (WAITS.table), since asking is how it shows it's still there. */
export const HOLD = { ms: 12_000 }
/** What a page that has stopped asking can miss: a throw or two. */
const MOST = 60
/** The whole of what a screen shows, so the newest is the only one anybody needs. */
const WHOLE = /^\{"t":"(view|door)"/

export class Line implements Screen {
  private n = 0
  private out: [number, string][] = []
  private wake?: () => void
  private shut = false
  constructor(private readonly gone: () => void) {}

  send(data: string) {
    this.out = [...(WHOLE.test(data) ? this.out.filter(([, d]) => !WHOLE.test(d)) : this.out), [++this.n, data] as [number, string]].slice(-MOST)
    this.wake?.()
  }
  close() { if (this.shut) return; this.shut = true; this.gone(); this.wake?.() }

  /** Everything after number `after`, as soon as there is anything; nothing at all once it's closed. */
  async wait(after: number, given?: AbortSignal): Promise<[number, string][] | undefined> {
    this.out = this.out.filter(([n]) => n > after)
    // A second question means the first one's answer was lost on the way.
    this.wake?.()
    if (!this.out.length && !this.shut) {
      await new Promise<void>(yes => {
        const timer = setTimeout(done, HOLD.ms)
        const mine = this.wake = done
        const self = this
        function done() { clearTimeout(timer); given?.removeEventListener('abort', done); if (self.wake === mine) self.wake = undefined; yes() }
        given?.addEventListener('abort', done)
      })
      // Whatever else is said in the same breath goes with it.
      await Bun.sleep(0)
    }
    return this.shut ? undefined : [...this.out]
  }
}
