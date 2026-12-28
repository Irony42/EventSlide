/**
 * Moves a Node process's clock ahead by `CLOCK_SHIFT_DAYS` days, so that a run of the tests answers
 * "which of them go red on that day?" before the day comes.
 *
 * A test that compares a written date with the real clock passes until that date is behind, then
 * turns every pull request red at once. The nightly run loads this file (`nightly.yml`), and by hand:
 *
 *   CLOCK_SHIFT_DAYS=60 NODE_OPTIONS=--import=./tools/shiftClock.mjs npx vitest run --project web
 *
 * Only the real clock moves. `Date.now` is replaced on the original object and never through the
 * proxy, so a test that spies on it, or installs fake timers, still gets exactly the date it asked for.
 * SQLite and the file system keep today's date: that is why the run is the web project's. So does
 * `Intl.DateTimeFormat().format()` with no date given, which nothing in `web/src` calls.
 */
const asked = (process.env['CLOCK_SHIFT_DAYS'] ?? '').trim()
const days = asked === '' ? Number.NaN : Number(asked)
if (!Number.isFinite(days)) throw new Error('CLOCK_SHIFT_DAYS must be a number of days')

if (days !== 0) {
  const RealDate = Date
  const realNow = RealDate.now.bind(RealDate)
  const shiftedNow = () => realNow() + days * 86_400_000

  RealDate.now = shiftedNow
  const Shifted = new Proxy(RealDate, {
    construct: (target, args, newTarget) =>
      Reflect.construct(
        target,
        args.length > 0 ? args : [shiftedNow()],
        newTarget === Shifted ? target : newTarget,
      ),
    apply: (target) => new target(shiftedNow()).toString(),
  })
  // `new (aDate.constructor)()` asks for now as well.
  RealDate.prototype.constructor = Shifted
  globalThis.Date = Shifted
}
