import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

/**
 * Two projects, one runner.
 *
 * `server` runs on Node against real SQLite `:memory:` databases and temp dirs.
 * `web` runs on jsdom with Testing Library. They share this transform pipeline, so
 * there is one TypeScript story for the whole repo — which is what 1.0's ts-jest
 * preset never managed for the React half.
 */
/**
 * One shard of the suite (`--shard=1/4`, the `unit` job of ci.yml) sees one part of the coverage, so
 * the gates below would fail on every shard whatever the tests do. They are left out there and
 * applied once, by the `quality` job, to the merged coverage (`--merge-reports`, no `--shard`).
 */
const IS_SHARD = process.argv.some((argument) => argument.startsWith('--shard'))

export default defineConfig({
  test: {
    // No on-disk module cache. Vitest 5 turns it on by itself and keys an entry by the
    // module's own text, but the guards read the tree with an eager `import.meta.glob`, whose
    // result depends on which files exist and not on the text of the module holding it. A
    // cached entry written before a file was added (or in another worktree sharing
    // `node_modules`) is served unchanged: `keysRead.guard.test.ts` then failed with every
    // `admin.venuePhoto*` sentence "unread" while `VenuePhotoField.tsx` read them, and any edit
    // to the guard made it pass. The opposite is worse: a guard stays green after someone adds
    // the file it exists to catch. A clean CI checkout never sees this, so nothing there
    // would have said so.
    fsModuleCache: false,
    projects: [
      {
        test: {
          name: 'server',
          environment: 'node',
          // `scripts/` is in here so that a test written next to an operator tool is
          // actually collected. It was not, and that was not hypothetical:
          // `scripts/backup.test.ts` was sitting in the tree with fifteen tests in it,
          // collected by nothing and run by no one — `vitest list --project server`
          // reported 0 from `scripts/` before this line and 15 after. A test file that
          // never runs is the same failure as a snapshot suite no CI job executes, and
          // it is worse than absent because it reads as coverage.
          include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
          // A single event-scoped SQLite file per test keeps these isolated, so
          // there is no reason to serialise them.
          isolate: true,
          testTimeout: 10_000,
        },
      },
      {
        plugins: [react()],
        // What `web/vite.config.ts` injects at build time, fixed. A component test is about
        // the component: it must not change when `package.json` is bumped for a release,
        // and it must be able to tell these values from what `GET /api/about` answers.
        define: {
          __APP_VERSION__: JSON.stringify('0.0.0-build'),
          __SOURCE_URL__: JSON.stringify('https://source.test/eventslide/tree/v0.0.0-build'),
        },
        test: {
          name: 'web',
          environment: 'jsdom',
          include: ['web/**/*.test.{ts,tsx}'],
          setupFiles: ['./web/src/testing/setup.ts'],
          css: true,
          testTimeout: 10_000,
        },
      },
    ],

    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'html', 'lcov'],
      reportsDirectory: './coverage',
      // `scripts/` is here because it is production code by any honest definition:
      // `migrate.ts` is what an operator runs against the database holding someone's
      // wedding album, `purge.ts` and `restore.ts` delete and overwrite it. It was
      // outside `include` entirely, so it did not appear in the report at all — not as
      // a low number, as nothing, which is the one way a gap stays invisible.
      include: ['src/**/*.ts', 'web/src/**/*.{ts,tsx}', 'scripts/**/*.{ts,mts}'],
      exclude: [
        '**/*.test.{ts,tsx}',
        '**/*.d.ts',
        // Test doubles and harnesses are themselves covered by the port contract
        // suites; counting them again would only inflate the number.
        'src/application/testing/**',
        // Fixtures and the album generator of the book's property tests.
        'src/domain/**/testing/**',
        'src/interface/http/testing/**',
        // The in-process SMTP relay the mailer adapter is tested against: a test double,
        // exercised by the Mailer contract suite, not production code.
        'src/infrastructure/**/testing/**',
        'web/src/testing/**',
        // Any `testing/` folder, not just the top-level one: a port's contract suite
        // lives beside the port it describes (web/src/lib/offline/testing/), exactly as
        // src/application/testing/contracts/ does on the server side.
        'web/src/**/testing/**',
        // The composition root and the bootstrap, run end to end by the Playwright suite. The workers and
        // sweepers beside them do have branches and tests of their own, but no gate here: a test of
        // theirs that goes missing shows nowhere.
        'src/main/**',
        'web/src/main.tsx',
        // Barrel files re-export only.
        '**/index.ts',
        // The README's screenshot driver: run by a maintainer to photograph a throwaway
        // server, touching nobody's data, and asserting nothing by design. Named rather
        // than left out of `include` by its extension, so the next `.mts` under
        // `scripts/` is counted by the ratchet below instead of skipped in silence.
        'scripts/showcase.mts',
        // The photo book's showcase (spec 26): a maintainer runs it to render every style over a
        // demo album and look at the pages; it asserts nothing by design.
        'scripts/bookShowcase.mts',
      ],

      /**
       * Gates, not goals. Domain and application are pure or fake-driven, so 100%
       * is achievable and the gate genuinely catches an unhandled rule. Adapters sit
       * lower on purpose: some error branches need a real disk failure to reach, and
       * faking that proves nothing.
       *
       * The percentages are ratcheted, up only: each is the level measured on 2026-11-07 by
       * two identical full runs, rounded down to the integer, and none was ever lowered.
       * Measured then (statements / branches / functions / lines): infrastructure
       * 97.21 / 91.61 / 98.54 / 98.09, interface 98.59 / 95.44 / 98.04 / 98.79, web
       * 97.12 / 92.78 / 97.45 / 98.39. Windows skips a few platform-specific tests that
       * Linux CI runs, so CI measures at least as much on those files. When a number
       * rises, raise its gate to the new floor in the same change.
       */
      ...(IS_SHARD
        ? {}
        : {
            thresholds: {
              'src/domain/**': { statements: 100, branches: 100, functions: 100, lines: 100 },
              'src/application/**': { statements: 100, branches: 100, functions: 100, lines: 100 },
              'src/infrastructure/**': { statements: 97, branches: 91, functions: 98, lines: 98 },
              'src/interface/**': { statements: 98, branches: 95, functions: 98, lines: 98 },
              'web/src/**': { statements: 97, branches: 92, functions: 97, lines: 98 },

              /**
               * `scripts/` is a ratchet, not a floor, and the negative numbers are what say
               * so: a negative threshold is the maximum number of *uncovered* entities
               * allowed, rather than a percentage that must be reached. They are pinned to
               * the debt as measured, so the gate is green as it stands and fails the moment
               * the untested surface grows — a new operator tool with no test pushes the
               * count past the pin and `npm run test:coverage` names the number it exceeded.
               *
               * A percentage floor was the obvious move and it is the wrong one here: the
               * three files that carry most of the debt are near 0%, so the only floor they can
               * pass is 0, and a threshold of 0 is a threshold that cannot fail — the same
               * thing the visual suite was doing in CI before this change, and worse than
               * having none.
               *
               * **These numbers go down as tests land, and never up.** Raising one to admit a
               * new untested script is how a ratchet becomes a rubber stamp; write the test
               * and lower the number instead. They are the uncovered counts of a full
               * `npm run test:coverage` (54 statements, 54 branches, 11 functions, 44 lines), not of the
               * scripts' own tests alone, and they were once set 70 statements above that, room for a
               * script of about that size to land untested without a word.
               * `backup.ts` and `restore.ts` show the shape — they sit near 90% because
               * `scripts/backup.test.ts` and `scripts/restore.test.ts` drive the real CLIs — and since
               * the operator-scripts lot `purge.ts`, `migrate.ts` and `seedDemo.ts` follow it: each exports
               * `run` and has a test file driving it against temp directories.
               */
              'scripts/**': { statements: -54, branches: -54, functions: -11, lines: -44 },
            },
          }),
    },
  },
})
