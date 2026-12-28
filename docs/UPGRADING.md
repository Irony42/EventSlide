# Upgrading EventSlide

For the person who runs an EventSlide installation: what a version number promises, how to
move from one version to the next, how to go back, and how a change that will hurt you is
announced. It applies from 2.1.0: earlier builds of `main` do not carry the backup commands in
the image.

## The short version

- **Run a tagged release (`vX.Y.Z`), not the tip of `main`.** A break lands on `main` before
  it is tagged, and the tag is the point where it is written down.
- **Back up first, and take the archive off the machine.** Migrations only go forward, so once
  one has run, a backup is the only way back.
- **Not on the day of an event.** Going back restores the backup and loses whatever was
  uploaded after it.
- **Read the [CHANGELOG](../CHANGELOG.md) from your version to the one you want.** In a major
  release, `BREAKING` lists what stops working. In any release, "Behaviour changes to check
  before upgrading" lists what to look at before you pull.
- Then `git fetch --tags && git checkout vX.Y.Z && docker compose pull && docker compose up -d`.
  The steps are [below](#upgrading-with-docker), and the image they pull is
  [described here](#which-image-tag).

## What a version number promises

Versions are `MAJOR.MINOR.PATCH`.

- **A patch (`3.0.1`) fixes a bug** and changes nothing you could have relied on. Fixes are
  released as the next version, with no maintenance branch for an older minor, so the way to
  get one is to upgrade.
- **A minor (`3.1.0`) adds, and takes nothing away.** It may add settings (off, or at
  today's behaviour, until you set them), endpoints, screens and migrations. It may add a
  warning at boot about something a later major will change. It may mark something
  deprecated. It does not remove or rename anything listed below, and it does not refuse to
  start on a configuration that started before.
- **A major (`4.0.0`) is the only release that may break something.** It may remove or
  rename a thing on the list below, change what a default does to an existing installation,
  or refuse to start on a configuration that used to start. It is never silent: the CHANGELOG
  entry has a `BREAKING` section, [a section of this page](#upgrading-to-a-major) says what to
  change, and the commit that broke it is marked `feat!:` (or `fix!:`).

**What counts as breaking** is measured against what EventSlide promises you, which is:

- **The HTTP API under `/api`**, as [docs/API.md](API.md) §§1–8 writes it, including the
  `code` of every error. A client you wrote against it keeps working through every minor.
- **The settings**: their names, the values they accept and their defaults, as
  [`.env.example`](../.env.example) lists them, and the service and `/data` volume of
  [`compose.yaml`](../compose.yaml).
- **Your data.** Every upgrade carries your database and your photographs forward, and an
  archive taken by an older release restores into a newer one.
- **The operator commands**: `backup` (and its `--verify`), `restore` and `purge`, as
  `node dist/ops/scripts/<name>.js` in the image, and as `npm run backup`, `backup:verify`,
  `restore` and `purge` in a checkout.

**What is not promised**: how the web app looks or how its sentences are worded, the text of
a log line or of an error's `message` (this page quotes a few so that you can recognise them,
and is tested against the code, but their wording may change), and the layout of `src/`.
EventSlide is not published as a library today; the package is private.

### Defaults, refusals and data

A change that makes an existing installation behave differently arrives in two steps.

1. **A minor warns.** The server logs a warning at boot, and the CHANGELOG lists it under
   "Behaviour changes to check before upgrading". 3.0.0 introduced three such warnings, for a
   production box with no `PUBLIC_URL`, for one with a secure cookie and `TRUST_PROXY_HOPS=0`,
   and for `MAIL_FROM` set without `SMTP_URL`: they are warnings, and none stops the boot. A
   fourth says, in any environment, that `GUEST_SELF_DELETE_GRACE_SECONDS` does nothing: it is
   deprecated, and 4.0.0 removes it.
2. **The next major changes it, at the earliest.** A refusal to start is only ever added in a
   major, with its own `BREAKING` entry.

A new limit that can refuse a request which was accepted before is a change of default too:
it ships off, or waits for a major.

A default that **destroys data**, such as a retention period that deletes albums, goes one
step further. It starts as an opt-in, becomes the default only in a later major, and then
only for what is created after that: events that exist keep what they have.

**Deprecation.** Something that will be removed is first marked `### Deprecated` in the
CHANGELOG and, where the code can, logs a warning when it is used. It stays for at least one
minor release and 90 days, whichever is longer, and is removed only in a major.

**Security is the exception to the waiting, not to the numbering.** If keeping the old
behaviour keeps a vulnerability, it is not kept for a deprecation period. A fix that breaks
something on the list above is still a major, and its `BREAKING` entry says why there was no
warning first.

**This policy applies to every release after 2.1.0.** 2.1.0 and what came before were not held
to it, and its entry lists what it changed under "Behaviour changes to check before
upgrading": the error code `event.slugTaken` is gone, and an unset NODE_ENV now means
production, which refuses a boot without real secrets. A major would have carried both. 3.0.0
is the first release held to it.

## Migrations

A schema change is a numbered migration in `src/infrastructure/db/migrations/`.

- **They run at boot.** The server applies every pending migration, in order, each in its own
  transaction, before it opens its port. There is no migration command to run in the image.
  A release that carries migrations says so in its CHANGELOG entry. In a checkout,
  `npm run db:status` lists what is applied and what is pending, and `npm run db:migrate`
  applies them with readable output instead of waiting for `npm start`. `restore --dry-run`,
  run by the new version against the archive you have just taken, lists as a note the
  migrations it would have to apply to that database ("the archive predates this build").
- **They are append-only.** A migration that has been released is never edited and never
  renumbered. Each one is checksummed in the `schema_migrations` table, and the server
  refuses to start if a recorded migration differs from the code ("has changed since it was
  applied"). That matters to you only if you maintain a fork.
- **They are SQL, and only SQL.** The migrator runs the text of a migration and never any
  program code, so whatever happens to the rows you already have is what one SQL statement
  can compute. Where a feature needs a value those rows cannot be given, they keep a default
  or `NULL` and the feature treats that as "not set": photographs uploaded before missions
  existed are filed under no mission, for example.
- **They only go forward.** There is no `down`. Undoing a schema change on a live album is a
  data-loss operation, so the way back is a backup ([Going back](#going-back)).

Skipping minors is fine: a database two minors behind receives both sets of migrations in one
boot. **Do not skip a major.** Upgrade to the newest release of the major you are on first and
run it: its boot log and its "Behaviour changes to check before upgrading" entries are where a
change coming in the next major is flagged first. Then move to the next major, and read its
section below.

## Upgrading with Docker

From the directory holding `compose.yaml`. The checkout is what chooses the version:
`compose.yaml` of a release names the image of that release, `ghcr.io/irony42/eventslide:X.Y.Z`,
and `docker compose pull` fetches it. Nothing is built on your machine. To build the image from
the checkout anyway (a modified copy, a commit no release names), see
[Building the image yourself](#building-the-image-yourself), which changes step 4 and nothing else.

1. **Choose the moment**: between events, with nobody about to upload.
2. **Read the CHANGELOG** for every release between yours and the target. Your version is
   `version` in `GET /api/health`, except on 2.1.0, which reports `2.0.0` (see
   [Upgrading to 3.0](#upgrading-to-30)).
3. **Back up, verify, and take it off the volume.** The server stays up while you do.
   [Running an event](OPERATING.md#backups) has the reasoning and the variants. Keep the archive
   **outside the checkout**: it is the one directory you are about to `git checkout` in, and
   building the image from it ([below](#building-the-image-yourself)) would send an album-sized
   archive to Docker along with the source.

   ```bash
   mkdir -p "$HOME/eventslide-backups"
   docker compose exec eventslide node dist/ops/scripts/backup.js
   A=eventslide-2026-09-12T08-00-00Z   # the name it printed
   docker compose cp "eventslide:/data/backups/$A" "$HOME/eventslide-backups/" &&
     docker compose run --rm -v "$HOME/eventslide-backups/$A:/restore:ro" eventslide \
       node dist/ops/scripts/backup.js --verify /restore
   ```

   Keep your `.env` with the archive: the secrets are not in it.

4. **Get the new version and start it.**

   ```bash
   git fetch --tags && git checkout vX.Y.Z
   docker compose pull
   docker compose up -d
   ```

   `pull` fetches the image that `compose.yaml` of that release names; `up -d` then recreates
   the container on it, and keeps the data volume. To check that the image is the one this
   repository published, see [Checking the signature](IMAGE-SOURCES.md#checking-the-signature).

   If `git checkout` refuses because you edited `compose.yaml`, `git stash` the edit, check
   out, and apply it again by hand. A `compose.override.yaml` avoids this next time, with one
   catch: Compose adds to a list such as `ports:` and does not replace it. The data volume
   survives the recreation. Never add `-v` to a `docker compose down`: that deletes it.

5. **Watch the first boot.** `docker compose logs --tail 100 eventslide` shows an
   `applied migrations` line with their ids when there were any, and then the listening
   line. A refused configuration exits with code 78 and lists every problem at once. A
   migration that fails says `failed and was rolled back`, and that is only the one that
   failed: the ones before it in the same boot stay applied. Either way the container
   restarts and fails again until you fix it or go back.
6. **Check it.** `GET /api/health` answers with the new `version`, `GET /api/ready` answers
   200, and `/admin` signs you in. Open a test event's wall before you rely on it.

Once the upgrade has held, delete the copy on the volume, naming the archive again so that an
empty variable cannot widen the command, and keep the one off the machine:

```bash
A=eventslide-2026-09-12T08-00-00Z
docker compose exec eventslide rm -r "/data/backups/${A:?name the archive}"
```

### Without Docker

`npm run` does not read `.env`, so `backup`, `restore` and `db:migrate` need `DATABASE_PATH`
and `MEDIA_ROOT` in the environment, as the server has them.

```bash
npm run backup                 # then copy the archive somewhere that is not this machine
# stop the server, then:
git fetch --tags && git checkout vX.Y.Z
npm ci && npm run build
npm start                      # applies the migrations, like the image does
```

## Going back

What you can do depends on how far the new version got.

- **It never booted**: the image would not pull, or it stopped on a refused configuration
  before it reached the database. Nothing on disk changed. `git checkout <old-tag>` and
  `docker compose up -d`, after `docker compose pull` if the old image is no longer on the
  machine. An old tag before 3.0.0 names an image that was never published: its `compose.yaml`
  builds it, so `docker compose up -d --build` is what it takes.
- **It booted, or began to.** Check out the old tag and start the old version on the data
  (`git checkout <old-tag>`, then the same as above). It tells you which case you are in:
  - **It refuses with "downgrading is not supported."** The new version applied a migration,
    including when it applied some and then failed, and the old one will not run on a database
    that holds a migration it does not know. It refuses before it changes your data. The way
    back is the archive from step 3, restored **by the version that took it**, with the
    server stopped:

    ```bash
    git checkout <old-tag>              # the version you came from
    docker compose pull                 # before 3.0.0, `docker compose build` instead
    docker compose stop eventslide
    A=eventslide-2026-09-12T08-00-00Z   # the archive from step 3
    docker compose run --rm -v "$HOME/eventslide-backups/$A:/restore:ro" eventslide \
      node dist/ops/scripts/restore.js /restore --dry-run
    docker compose run --rm -v "$HOME/eventslide-backups/$A:/restore:ro" eventslide \
      node dist/ops/scripts/restore.js /restore --force
    docker compose up -d
    ```

    **Everything uploaded since the backup is gone**, and `--force` overwrites what is there
    now. Without Docker, the same is `git checkout <old-tag> && npm ci && npm run build`, then
    `npm run restore -- <archive> --force` with the server stopped, then `npm start`.

  - **It starts.** No migration was applied, and the schema is as the old version knows it.
    That is all that is promised: the new version may have written values the old one handles
    badly, so if anything looks wrong, restore the archive anyway.

The version that restores has to be the one that took the archive, or a newer one: an older
version refuses an archive taken by a newer release ("Restore it with the version that
produced it"). Restoring an old archive with the **new** version does something different. It
brings the restored database forward to the new version, which is how you move an installation
to a new machine, and is not a way back.

## Which image tag

`compose.yaml` runs `ghcr.io/irony42/eventslide:X.Y.Z` for the release you have checked out.
Each release is published under these tags, for `linux/amd64` and `linux/arm64`:

| Tag          | Follows                                                    | Use it                                         |
| ------------ | ---------------------------------------------------------- | ---------------------------------------------- |
| `3.0.1`      | that release, and nothing else                             | **by default**: it is what `compose.yaml` says |
| `3.0`        | the newest patch of 3.0                                    | if you want fixes without choosing the moment  |
| `3`          | the newest minor and patch of 3, **never the next major**  | the same, wider                                |
| `3.1.0-rc.1` | that release candidate, and no other tag ever points at it | to try a release before it is one              |

Every commit merged on `main` is also built into a **separate package**,
`ghcr.io/irony42/eventslide-edge`, tagged `main` (the newest) and `main-<commit>`, for
`linux/amd64` only (`.github/workflows/edge.yml`). It is for a staging box that wants what has
been merged and not yet released. **Never run it in production**: it carries migrations no
release has announced, and a migration runs in one direction only.

There is no `latest`, on purpose: it would cross a major, and a major is the release that may
break something, so it is one you choose. A floating tag (`3.0`, `3`) moves under you the next
time you `docker compose pull`, **and the migrations of the release it moved to run at the next
start, in one direction only**: it is a way to upgrade without deciding when, so keep it out of
the days around an event, and take the backup of step 3 first all the same.

To change the tag without editing `compose.yaml` (which `git checkout` would then refuse to
move), put it in a `compose.override.yaml` next to it:

```yaml
services:
  eventslide:
    image: ghcr.io/irony42/eventslide:3.0
```

A tag names a release. The thing that cannot change under you is the **digest**:
`image: ghcr.io/irony42/eventslide:3.0.1@sha256:…` runs exactly that image or nothing, and it
is what the signature belongs to ([IMAGE-SOURCES.md](IMAGE-SOURCES.md#checking-the-signature)). The
release workflow can be run again for a tag whose release failed half way, which pushes that
tag again; a release that completed is not pushed twice.

## Building the image yourself

For a copy you modified, a commit that no release names, or a machine that cannot reach
`ghcr.io`. `compose.build.yaml` swaps the published image for a build of the checkout, and every
other line of `compose.yaml` (the ports, the volume, the hardening, the settings) stays what it is:

```bash
git fetch --tags && git checkout vX.Y.Z   # or any commit
docker compose -f compose.yaml -f compose.build.yaml up -d --build
```

Give both files to every later command as well (`logs`, `exec`, `down`, `run`), or Compose reads
`compose.yaml` alone and looks for the published image. What you build is named
`eventslide:X.Y.Z`, so that it is never taken for the signed one, and it is not signed. If you
changed the code and other people use your copy, the AGPL asks you to offer them your source:
set `SOURCE_CODE_URL` ([licensing FAQ](LICENSING-FAQ.md)).

## How a break is announced

In the order you meet it:

1. **Before, where it can be.** A minor logs a warning at boot and lists the change under
   "Behaviour changes to check before upgrading", or marks the thing `### Deprecated`. That is
   how a default, a refusal or a removal is flagged. It is not everything: a break to the HTTP
   API has no warning at boot and is first announced in the release that makes it.
2. **At the release.** The CHANGELOG entry has a `### BREAKING` section,
   [this page](#upgrading-to-a-major) gets a section for the major, and the release notes on
   GitHub link to both. Read the `BREAKING` section before you upgrade to a major, whether or
   not anything warned you.
3. **Where to hear.** Watch the repository's releases on GitHub (Watch, Custom, Releases).

A minor or a patch never has a `BREAKING` section, and a major always does.
`scripts/changelogPolicy.test.ts` holds the CHANGELOG to that.

## Upgrading to a major

Each major gets a section after this one, titled `Upgrading to N.0`, written in the pull
request that breaks something and kept afterwards. It says who is affected, what to change and
in which order, and how to tell it worked.

## Upgrading to 3.0

3.0.0 is the AGPL release and the first major held to this policy. If you run EventSlide
unmodified the licence asks nothing more of you ([licensing FAQ](LICENSING-FAQ.md)); what can
stop an existing installation is the `BREAKING` section of the [CHANGELOG](../CHANGELOG.md), and
the steps below are that list in the order you meet it. Read it once before you start: it says
why each change was made and what there was no warning for.

**Who is affected.** Everyone who upgrades from 2.x. Go in this order.

1. **Be on 2.1.0, and back up with it.** The newest release of the 2.x line carries the Docker
   backup commands the steps [above](#upgrading-with-docker) use, and it is the version that
   can restore the archive if you go back: 3.0.0 applies migrations 008, 009, 010, 011, 012, 013 and 014, and
   2.1.0 refuses a database that holds them ("downgrading is not supported"). Migrations 013 and 014
   build indexes, which takes a moment on a large database: the first boot is not instant. A build of
   2.1.0 reports `2.0.0` in `GET /api/health`, in its image tag and in its backup manifest,
   because the tag was cut before `package.json` was bumped: `git describe --tags --match 'v*'`
   in your checkout says which release you are on.
   - **From 2.0.0, make the hop to 2.1.0 first, and treat it as an upgrade of its own.** The
     2.0.0 image has no backup command, and 2.1.0 applies migrations 002 to 007, which 2.0.0
     refuses to run on. Stop the container and copy the data volume (or run `npm run backup`
     from a checkout, [below](#without-docker)) before you start 2.1.0, and take the Docker
     backup again once it runs.
2. **Read your `.env`, and check Docker Compose.** `compose.yaml` now needs Docker Compose
   2.24 or later (`docker compose version`), and passes every key of `.env` to the container,
   where it used to pass only the few the file names. Remove each line you did not mean to
   apply. Look first at `DATABASE_PATH` and `MEDIA_ROOT`: the values in `.env.example`
   (`./data/eventslide.sqlite`, `./media`) override the `/data` paths the image sets, and
   point the server away from your volume. `PORT` too: `compose.yaml` publishes `${PORT:-4300}:4300`
   and the server now listens on the `PORT` of `.env` inside the container, so a `PORT=8080` that only
   meant "publish on 8080" leaves the mapping pointing at a port nothing listens on. Leave it out of
   `.env`, or change the mapping. If you copied the file before 3.0.0, it also sets
   `GUEST_SELF_DELETE_GRACE_SECONDS`, which nothing ever read (the grace is a setting of each
   event): it is deprecated, 3.0.0 warns at boot that it does nothing, and you can remove it.
3. **Check `PUBLIC_URL`.** It is the address in every join link, QR code and mail, and four
   checks of it are new. In production, a plain `http` address is refused whatever the case of
   its scheme (`HTTP://photos.example.com`); the one exemption is the host `localhost`, and
   nothing that starts with it (`http://localhost.example.com` is refused). Whatever the
   environment, a value is refused if it ends in a space or a tab, has a tab or a line break
   inside it, carries a user name or a password, or has a `?` or a `#` anywhere, even a bare
   one: write a `?` or a `#` that belongs in a path prefix as `%3F` or `%23`. The boot exits
   with code 78, names `PUBLIC_URL` and never repeats the value. What boots is handed on
   in its canonical form: `HTTPS://Photos.Example.com:443/` becomes `https://photos.example.com`,
   and a path prefix is kept. With no `PUBLIC_URL` in production the box still boots, with a
   warning.
4. **Look at the settings.** The server checks the new ones at boot and exits with code 78 on a
   value that does not fit, naming the variable, so if your environment already sets one of these
   names for another purpose, change or remove it first. An empty value counts as not set, except
   for `REQUIRE_OPERATOR_2FA` and the eight numeric limits (the rows of the table below from
   `MIN_FREE_DISK_BYTES` to `RETENTION_CAP_NOTICE_DAYS`), which it stops. [`.env.example`](../.env.example) says
   what each is for.

   | Setting                                                                                 | Default      | Accepts                                                                                                 |
   | --------------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------- |
   | `SUPPORT_URL`, `REPORT_URL`, `LEGAL_TERMS_URL`, `LEGAL_PRIVACY_URL`, `LEGAL_NOTICE_URL` | none         | an `https` URL without credentials, or a path that starts with one `/`                                  |
   | `LEGAL_TERMS_VERSION`                                                                   | none         | at most 32 letters, digits, `.`, `_` or `-`, starting with a letter or a digit; needs `LEGAL_TERMS_URL` |
   | `SOURCE_CODE_URL`, `DONATION_URL`, `BUDGET_URL`                                         | none         | an `https` URL without credentials                                                                      |
   | `SOURCE_REF`                                                                            | none         | a git tag, branch or commit (the image's build argument, for an unmodified upstream tag)                |
   | `OPERATOR_NAME`, `OPERATOR_CONTACT_EMAIL`                                               | none         | a name of at most 100 characters; one address, which needs the name                                     |
   | `SMTP_URL`, `MAIL_FROM`                                                                 | none         | the forms `.env.example` shows; `SMTP_URL` needs `MAIL_FROM`                                            |
   | `EVENT_CREATION`                                                                        | `anyAccount` | `anyAccount` or `clientMembers` (which needs `SITE_ADMIN=on`)                                           |
   | `OPERATOR_RESET_LINKS`                                                                  | `mailOnly`   | `mailOnly` or `copyLinkWithOwnerApproval` (which needs `SITE_ADMIN=on`); case matters                   |
   | `AUDIT_RETENTION_DAYS`                                                                  | `365`        | a whole number of days, 365 to 3650                                                                     |
   | `MFA_ENCRYPTION_KEY`                                                                    | none         | the form `.env.example` shows; never equal to `SESSION_SECRET` or `GUEST_TOKEN_SECRET`                  |
   | `REQUIRE_OPERATOR_2FA`                                                                  | `false`      | `true`, `false`, `1` or `0`; `true` needs a valid `MFA_ENCRYPTION_KEY` and `SITE_ADMIN=on`              |
   | `MIN_FREE_DISK_BYTES`                                                                   | `1000000000` | a positive whole number                                                                                 |
   | `MAX_CONCURRENT_UPLOAD_REQUESTS`                                                        | `4`          | a whole number, 1 to 1000                                                                               |
   | `MAX_QUEUED_CLIPS_PER_EVENT`                                                            | `20`         | a whole number, 1 to 500                                                                                |
   | `GUEST_WRITE_RATE_LIMIT_PER_MINUTE`                                                     | `300`        | a whole number, 1 to 6000                                                                               |
   | `MAX_STREAMS_PER_CLIENT`, `MAX_STREAMS_TOTAL`, `MAX_SUBSCRIBERS_PER_EVENT`              | 12, 500, 200 | whole numbers, up to 10000, 100000 and 10000                                                            |
   | `RETENTION_CAP_NOTICE_DAYS`                                                             | `30`         | a whole number, 1 to 365                                                                                |
   | `SQLITE_SHUTDOWN_CHECKPOINT`                                                            | `truncate`   | `truncate`, `passive` or `none`                                                                         |
   | `NEW_CLIENT_MAX_EVENTS`, `NEW_CLIENT_MAX_EVENTS_PER_PERIOD`                             | none         | a positive whole number; needs `SITE_ADMIN=on`                                                          |
   | `NEW_CLIENT_MAX_TOTAL_BYTES`, `NEW_CLIENT_MAX_EVENT_QUOTA_BYTES`                        | none         | a positive whole number; needs `SITE_ADMIN=on`; the second is at most `MAX_EVENT_QUOTA_BYTES`           |
   | `NEW_CLIENT_MAX_RETENTION_DAYS`, `NEW_CLIENT_MAX_LIVE_DAYS`                             | none         | a whole number, 1 to 3650 and 1 to 365; needs `SITE_ADMIN=on`                                           |
   | `NEW_CLIENT_CLIPS_ALLOWED`                                                              | none         | `true`, `false`, `1` or `0`; needs `SITE_ADMIN=on`                                                      |

   Three more things stop the boot. A whole number above 9007199254740991 (2^53 - 1) is refused
   for every setting that takes one, where it used to be rounded: `MAX_EVENT_QUOTA_BYTES=99999999999999999999`,
   written to mean "no limit", booted before. Leave it empty instead. Any other name that starts with
   `NEW_CLIENT_` is refused, because a misspelt ceiling would leave every new client with none. And
   the pairs in the table (a version without its address, a contact address without its name, `SMTP_URL`
   without `MAIL_FROM`, a client ceiling or `clientMembers` or a second factor required without
   `SITE_ADMIN=on`) are named together in one list.

   Four things only warn: a production box with no `PUBLIC_URL`, one with a secure cookie and
   `TRUST_PROXY_HOPS=0`, one with `MAIL_FROM` and no `SMTP_URL`, and any box that still sets the
   deprecated `GUEST_SELF_DELETE_GRACE_SECONDS`.

5. **Check the scripts and clients that call the API.**
   - An account that must change its password gets `403 auth.passwordChangeRequired` on every
     route but the three that let it see who it is, change the password and sign out.
   - After `POST /api/auth/password`, the other sessions of the account are signed out and
     the caller's `es_csrf` cookie is new: read it again, or the next write gets
     `403 request.csrfMismatch`.
   - An upload can now get `413 storage.boxFull` (less than `MIN_FREE_DISK_BYTES` free, or
     the free space cannot be read) or `429 upload.busy` (more than
     `MAX_CONCURRENT_UPLOAD_REQUESTS` in flight). A video clip can get `429 clip.queueFull`
     once its event has `MAX_QUEUED_CLIPS_PER_EVENT` clips queued, which is 20 whatever
     `MAX_QUEUED_CLIPS` says.
   - Signing in is throttled per account: after five failures from one network the next
     attempt gets `429 rate.limited` with a `Retry-After`, up to 15 minutes. Back off on a
     wrong password instead of retrying at once. A browser that has signed in before presents the
     `es_device` cookie the sign-in sets and is counted on its own.
   - **A moderator is invited by link.** `POST /api/events/:slug/moderators` takes `{ "email" }`
     and answers `201` with `status`, `expiresAt` and, when no mail went out (the box has no relay, or
     the relay refused it), a `link`; it creates no account. An account may write 30 invitations an hour
     (`429 rate.limited`). A script that sent `temporaryPassword` or `displayName` now gets
     `400 request.invalid`, and one that read `created` or `userId` finds neither. Stop typing a
     password, give the person the `link` (or let the mail carry it) and they make their own account
     when they open it. Sending a name and a password for an address that already has an account is
     `409 invitation.signInRequired`: that account signs in and accepts with an empty body; a dead one is `404 invitation.notFound`. An address is written
     to at most five times an hour: the sixth gets `429 invitation.tooManyForAddress`. Your own
     reverse proxy must not log `/invite/*`, `/api/invitations/*` or `/password/reset/*` (and, from 3.19, `/signup/confirm/*` and `/api/signup/confirm/*`), which carry a
     token.
   - **The server runs on Express 5.** A path with a doubled slash no longer reaches a route:
     a request for `/api//health` answers 404, so a base URL that ends in `/api/` joined to a path that starts with
     `/` breaks, in a script or in a probe. A body with a number above 9007199254740991 (a quota,
     a link lifetime) is `400 request.invalid`. The other differences a client or a proxy can see are
     listed in the CHANGELOG, under "Behaviour changes to check before upgrading".
6. **If the box runs for other people (`SITE_ADMIN=on`), decide three things.** `/api/site/*`, which
   answered nothing past its gate in 2.1.0, now carries the operator's API, and `/api/client/*` and
   `GET /api/me/limits` are mounted beside it: the CHANGELOG lists what they do, and every change an
   operator makes asks for a fresh confirmation of the person (`403 auth.stepUpRequired`). The operator
   is the first account the box ever had: 2.1.0 gave it the role, and it grants nothing inside an event.
   It works from the console, `/admin/site`.
   - **Password resets.** An operator's reset is mailed to the account and never shown to the
     operator, so a box with no `SMTP_URL` cannot reset one (`409 reset.mailerRequired`). Set the relay
     (`SMTP_URL` and `MAIL_FROM`), or choose `OPERATOR_RESET_LINKS=copyLinkWithOwnerApproval`, which
     hands the operator a link only after another owner of the account's client approved that request.
   - **A second factor for the operator.** Set `MFA_ENCRYPTION_KEY` (`openssl rand -base64 32`; a value of
     its own, kept in `.env` or a secrets manager, with a copy beside your backups: the archive does not hold it), restart, enrol the
     operator on `/admin/security`, and only then set `REQUIRE_OPERATOR_2FA=true`, so that the operator
     has a factor before the gate asks for one. Lose the key and an enrolled operator can sign in only
     with a recovery code.
   - **What a new client starts with.** `EVENT_CREATION` and the `NEW_CLIENT_*` ceilings are optional and
     off until you set them; a client that exists is never changed by them.
7. **Decide about the licence.** If you modify EventSlide and other people use your version
   over a network, publish your source and set `SOURCE_CODE_URL` to it. Unmodified, there is
   nothing to do.

Then take the steps of [Upgrading with Docker](#upgrading-with-docker), or
[without](#without-docker), with `vX.Y.Z` as `v3.0.0`.

**The image comes from the registry now.** Up to 2.1.0, `docker compose up -d --build` built it on
your machine and named it `eventslide:2.0.0`. From 3.0.0, `compose.yaml` pulls
`ghcr.io/irony42/eventslide:3.0.0`, so step 4 is `pull` and `up -d`; the data volume is the same
one. The old local image stays on disk until you remove it (`docker image rm eventslide:2.0.0`),
and you will need it only to go back to 2.1.0.

**How to tell it worked.** The first boot logs `applied migrations` with the ids 8 to 14
(only the ones your database lacked) and then the listening line; `GET /api/health` answers
`"version": "3.0.0"` and `GET /api/ready` answers 200. If the boot exits with code 78, the log
names the setting to fix. If anything else looks wrong, go back as [described above](#going-back):
restore the archive you took before the upgrade, with 2.1.0.

## Upgrading to 3.1

3.1.0 is a minor release: it adds and breaks nothing the policy above promises to keep, so there
is no `BREAKING` section and nothing to change in `.env`. This section is here because it changes
how every screen looks, and you will want to see that before an event rather than during one.

**Who is affected.** Everyone who upgrades from 3.0.x.

1. **Back up with the version you run now**, as always ([above](#upgrading-with-docker)). 3.1.0
   adds no migration: your database keeps the schema of 3.0.0, and the new data (an event's
   ambiance, the host's own venue photograph) lives in fields of the settings JSON that the older
   build does not read.
2. **Take the steps of [Upgrading with Docker](#upgrading-with-docker)**, or
   [without](#without-docker), with `vX.Y.Z` as `v3.1.0`. The image is
   `ghcr.io/irony42/eventslide:3.1.0`.
3. **Open an event you care about** on a phone, on the wall and in the console. Every event now wears
   an ambiance, and an event that never chose one wears the Guinguette, which is also the new look of
   the console and the sign-in page. An event that had the default accent shows the ambiance's own
   accent where it showed violet. The host can choose another ambiance in the event's settings.
4. **If a script writes an event's theme** (`PATCH /api/events/:slug/settings` with a `theme`), it must
   now send `ambiance` too; a theme without it is refused with `400 request.invalid`.
5. **If you restore a backup,** the host's venue photographs are in it with the media. A backup taken
   by 3.0.x has none, which is not an error.

**How to tell it worked.** The first boot logs no migration, and `GET /api/health` answers
`"version": "3.1.0"` and `GET /api/ready` answers 200. If anything looks wrong, go back as
[described above](#going-back): restore the archive you took before the upgrade.

## Upgrading to 3.2

3.2.0 is a minor release: it breaks nothing the policy above promises to keep, so there
is no `BREAKING` section and nothing has to change in `.env`. This section is here because it changes
what the guest upload and reaction limits count, and adds four settings.

**Who is affected.** Anyone who set `UPLOAD_RATE_LIMIT_PER_MINUTE`, `REACTION_RATE_LIMIT_PER_MINUTE`,
`JOIN_RATE_LIMIT_PER_MINUTE` or `MAX_CONCURRENT_UPLOAD_REQUESTS`, and everyone who hosts a room behind
one Wi-Fi network.

1. **Back up with the version you run now**, as always ([above](#upgrading-with-docker)). 3.2.0
   adds no migration: your database keeps the schema of 3.0.0.
2. **Take the steps of [Upgrading with Docker](#upgrading-with-docker)**, or
   [without](#without-docker), with `vX.Y.Z` as `v3.2.0`. The image is
   `ghcr.io/irony42/eventslide:3.2.0`.
3. **`UPLOAD_RATE_LIMIT_PER_MINUTE` (12) and `REACTION_RATE_LIMIT_PER_MINUTE` (30) now count per
   guest and event, not per client address and event.** Through 3.1 a whole venue behind one public
   address shared twelve sends and thirty reactions a minute. The default figures are unchanged; what
   they bound is one guest.
4. **Two new settings bound the address instead**, as a flood ceiling checked before the guest is
   identified: `UPLOAD_RATE_LIMIT_PER_IP_PER_MINUTE` (default 300) and
   `REACTION_RATE_LIMIT_PER_IP_PER_MINUTE` (default 600), each a whole number from 1 to 6000. Left unset,
   each is raised to the per-guest figure if you set that higher, so a box that raised the old
   per-address figure is never tightened by the upgrade.
5. **`JOIN_RATE_LIMIT_PER_MINUTE` defaults to 200** (it was 20). Each guest costs two requests (the lookup
   and the join). At 200 a minute one address still needs about ten years to try every code of the
   default length. A value you set yourself is kept: an override of `JOIN_RATE_LIMIT_PER_MINUTE=20`
   copied from `.env.example` is worth removing before an event with more than ten guests arriving
   together.
6. **Upload slots are counted per event, after the guest is identified.** `MAX_CONCURRENT_UPLOAD_REQUESTS`
   (default 4) still bounds the whole box, because every upload in flight holds memory. A request
   with no valid guest token no longer takes a slot, and one event can hold all but one of them: the
   new `MAX_CONCURRENT_UPLOAD_REQUESTS_PER_EVENT` defaults to one less than the box-wide figure (3 of
   4), at least 1, and the boot refuses a value above `MAX_CONCURRENT_UPLOAD_REQUESTS`. An event that
   asks for a fourth slot while its three are busy gets the same `429 upload.busy` as before.
7. **A body that does not finish arriving gives its slot back.** The new `UPLOAD_BODY_TIMEOUT_SECONDS`
   (default 600, a whole number from 1 to 86400) ends a photo or clip upload whose body is not fully
   received in time with `408 upload.timedOut` and closes the connection; the guest sends it again. If
   a reverse proxy sits in front, give it a body read timeout above this figure, so that the app
   answers first.

No rate limit became tighter. Items 6 and 7 are the only ones that can refuse a request 3.1 accepted:
an event alone on a box now gets three upload slots instead of four, and an upload still arriving
after ten minutes is refused. Neither needs a change in `.env`; raise either setting if your events
need more.

**How to tell it worked.** The first boot logs no migration, and `GET /api/health` answers
`"version": "3.2.0"` and `GET /api/ready` answers 200. If the boot exits with code 78, the log names
the setting to fix (a `MAX_CONCURRENT_UPLOAD_REQUESTS_PER_EVENT` above `MAX_CONCURRENT_UPLOAD_REQUESTS`,
for instance). If anything else looks wrong, go back as [described above](#going-back): restore the
archive you took before the upgrade.

## Upgrading to 3.3

3.3.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no
`BREAKING` section and nothing has to change in `.env`. This section is here because it adds three
migrations, changes a default, and because the host of a suspended client now sees less than it did.

**Who is affected.** Everyone who upgrades from 3.2.x (the migrations), anyone who never set
`AUDIT_RETENTION_DAYS`, and every box with `SITE_ADMIN=on` (the new operator routes, the suspension change
and the account self-erasure).

1. **Back up with the version you run now**, as always ([above](#upgrading-with-docker)). 3.3.0
   applies **migration 015**, which adds three nullable columns (`photos.taken_down_at`,
   `events.taken_down_at`, `events.purge_held_at`) and two partial indexes. No row changes. A 3.2.x
   build still reads the database, and ignores the columns, which means it would **serve again**
   whatever the operator had taken down: restore the archive you took, rather than running 3.2.x on
   a migrated database, if you go back. It also applies **migration 016**, one nullable column and an
   index (`events.name_fold`) for the operator's lookup by name; the server fills it for existing events
   the first time it starts, and nothing else changes.
2. **Take the steps of [Upgrading with Docker](#upgrading-with-docker)**, or
   [without](#without-docker), with `vX.Y.Z` as `v3.3.0`. The image is
   `ghcr.io/irony42/eventslide:3.3.0`.
3. **New operator routes** (`SITE_ADMIN=on` only, behind the operator's second factor and a fresh
   step-up, [API.md §1](API.md)): take a photograph or a whole event down by its id, put it back,
   hold an event's purge and release the hold. Each needs a written reason and writes one line in
   the audit log that is not in the client's own trail. A held event is skipped by the retention
   sweep and is not purged, nor has a photograph deleted, by its host or its guests.
4. **A suspended client's members no longer read photographs.** Until 3.2 the owner and moderators of
   a suspended client kept reading their photographs (the grid, the moderation queue, the album
   download and the media route); they now get `403 client.suspended` on those. They keep the
   dashboard, the settings, the counts and the audit trail. Resuming the client restores everything.
5. **Migration 017 adds the proof that an account accepted the terms of use**: `users.terms_version` and
   `users.terms_accepted_at`, and copies into them the latest acceptance still present in the audit log.
   Nothing is lost and no setting is needed; a box that sets no `LEGAL_TERMS_URL` records nothing and keeps
   the columns empty.
6. **`AUDIT_RETENTION_DAYS` now defaults to 365** (it was 1095). The value was already the floor, and it is
   what the hosted instance runs. **A box that never set it will, at the first retention sweep after the
   upgrade, delete audit lines older than a year.** If you need to keep them longer (the privacy policy you
   publish must then say so), set `AUDIT_RETENTION_DAYS=1095` in `.env` before you upgrade. A value you set
   yourself is kept. A box that left it unset and holds older rows logs one warning naming
   `AUDIT_RETENTION_DAYS` at boot, before the first sweep.
7. **With `SITE_ADMIN=on`, an account can delete itself**: `POST /api/auth/account/delete` and an entry
   "Delete my account" in the account menu, behind the password (and the authenticator's code when there
   is one), with the same refusals as the operator's route (an account that still owns an event is refused).
8. **Every guest is shown the privacy notice again** on their next visit, on every box. It now names the
   guests' feed "Photos from the evening" among those who see a published photo, and says that a guest
   can erase everything they sent from their phone; its revision changed, so an earlier acknowledgement
   reads as `outdated`. Nothing to set; expect each guest to tap through the notice once.
9. **A guest can erase their own contribution**: `DELETE /api/events/:slug/guests/me` and a button under
   "Your uploads" remove every photo and clip the guest sent, their reactions and their name, at once and for
   good, also after the host revoked them. It is refused on an event the operator holds for purge, and it
   leaves alone a photo the operator took down: that one is kept, with the guest's record stripped of its name.
10. **The panes' glass material is retired** (ADR 0012). An event's theme no longer carries `material`:
    responses drop the field, and `PATCH /api/events/:slug/settings` still accepts it and ignores it, so a
    script or a tab opened before the upgrade is not refused. Stored themes need no migration. The setting
    disappears from the host's page; the panes look as the opaque tier did.
11. **With `SITE_ADMIN=off`, items 3, 4 and 7 do not apply**: the routes are not mounted and no client is
    ever suspended. Items 1, 2, 5, 6, 8, 9 and 10 apply to every box.

**How to tell it worked.** The first boot logs migrations 015, 016 and 017 and `GET /api/health` answers
`"version": "3.3.0"`, and `GET /api/ready` answers 200. If anything looks wrong, go back as
[described above](#going-back): restore the archive you took before the upgrade.

## Upgrading to 3.4

3.4.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no
`BREAKING` section and nothing has to change in `.env`. This section is here because it changes what
guests, the room and hosts see and press, adds three fields to existing responses, and makes a guest's
phone read the server more often while a photo waits. It applies **no migration** and adds no setting.

**Who is affected.** Everyone who upgrades from 3.3.x. Items 2 and 3 matter to whoever runs a large
room or reads the wall and moderation responses with a script; items 4 to 6 to a host who briefs the
people on the night.

1. **Back up with the version you run now**, as always ([above](#upgrading-with-docker)). 3.4.0 applies no
   migration, so a 3.3.x build still reads the database as it was; going back is the usual restore of
   the archive you took, with nothing to undo in the schema.
2. **Take the steps of [Upgrading with Docker](#upgrading-with-docker)**, or
   [without](#without-docker), with `vX.Y.Z` as `v3.4.0`. The image is
   `ghcr.io/irony42/eventslide:3.4.0`.
3. **Three fields are added to existing responses**, all optional for a client and none removed:
   `firstFromGuest` on each item of `GET /api/events/:slug/wall`, `acceptsGuests` on the same
   response, and `allowedDecisions` on each row of the moderation queue
   ([API.md](API.md)). A script that compares these responses to a fixed shape sees extra keys. A wall
   that does not receive `acceptsGuests` (a tab opened before the upgrade, read by a new server)
   treats the event as open.
4. **A guest's phone polls `GET /photos/mine` while one of their photos waits for the host**: about every
   nine seconds (give or take two, every thirty after five minutes), only while the tab is visible,
   once on coming back to it, one request at a time, and not at all when no photo waits. The route has
   **no rate limit** of its own and has not been load-tested at the size of a large room: a hundred
   guests with a photo waiting is about eleven reads a second.
   Watch the load at the first big event.
5. **What the room sees changes.** A photo just published takes the next slide, three in a row at most;
   a guest's first photo carries "First photo from Julie" in the layouts that caption one photo; the
   wall asks the browser to keep the screen awake; and **Escape no longer hides the QR: `Q` does**. On a
   closed evening the wall drops the join card, the code, the QR and the missions and says "Thank you for coming!". A wall that is not served yet is a calm screen that lights up by itself. Tell the
   person at the projector about `Q`.
6. **What the host sees changes.** "Archive" and "Open to guests" ask first, and "Archive" is
   no longer offered on a live event (end it first); the toasts are one per move; "After the event"
   leads the page once the evening is ended; Z undoes a publication on the desktop console and the
   phone console gets a strip "Latest photos on the screen"; "Reject (N)" on three photos or more
   asks when one of them is not on the wall.
7. **The words changed**, in the five languages: "event" where the guest, the wall and the host used to read "gallery", "Event code" for "Access code", "Link for your guests" for "Invitation link", "End the event" for "Close the event", "Ambiance colour" for "Kraft". A printed guide or a screenshot that quotes the old words no longer matches.
   Nothing in the API, the `.env` file or a stored value changed with them.
8. **Nothing else changes for a box with `SITE_ADMIN=off`**, and nothing here is specific to
   `SITE_ADMIN=on`: every item applies to every box.

**How to tell it worked.** The first boot logs no migration and `GET /api/health` answers
`"version": "3.4.0"`, and `GET /api/ready` answers 200. If anything looks wrong, go back as
[described above](#going-back): restore the archive you took before the upgrade.

## Upgrading to 3.5

3.5.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no
`BREAKING` section. It applies **six migrations (018 to 023)**, adds a runtime dependency (`pdfkit`) and a
set of optional settings, and **opens the guestbook on every new event**. Back up with the version you run
now ([above](#upgrading-with-docker)): the migrations only go forward, and going back is the restore of that
archive. Take the steps of [Upgrading with Docker](#upgrading-with-docker), or [without](#without-docker),
with `vX.Y.Z` as `v3.5.0`; the image is `ghcr.io/irony42/eventslide:3.5.0`. The sections below say what each
part of the release changes.

### Welcome message and logo (spec 03)

- **No migration**: both live in the event's settings. The host writes a welcome message (280 characters, 4
  lines) and uploads a logo (PNG, JPEG or WebP, 2 MiB, re-encoded to WebP) on the settings page; guests see
  them on the join page and the upload screen, the room on the empty wall.
- **The logo is a new media variant**: it is covered by the quota, the sweeps and the backup, and a purge
  hold refuses changing it.
- **Rolling back to 3.4.x** drops the message and the logo at the first settings save.

### Printable supports (spec 02)

- A print page under the event's QR card (cards A6, posters A5 and A4). Nothing is stored, no route is added
  and no migration applies.

### Event statistics

- **One migration (018, `event_stats_counters`)**, applied at boot. It only adds a table, so a 3.4.x
  build still reads the database; going back is the usual restore of the archive you took.
- **Two counters are kept per event and per UTC day**: how many times the shared album's link was opened
  and how many times its ZIP was launched. They hold **no address, no browser, no link or guest identifier**,
  go with the event (purge and retention deadline), and appear only on the host's new statistics page.
- **`GET /api/events/:slug/stats`** is new. A script that lists the routes sees one more.

### The guestbook (spec 01)

- **One migration, `019_guestbook_entries`**, applied at boot: a new table, no existing row changes. It only goes
  forward, so take the usual backup first ([above](#upgrading-with-docker)); going back is the restore of that
  archive.
- **Two new event settings, `allowGuestbook` and `guestbookOnWall`.** An event created before this version reads
  the first as **off** and the second as **on**: an upgrade opens no free-text channel onto a room whose host was
  never asked. Nothing changes for an existing event until its host switches the guestbook on. **A new event, on
  the other hand, is created with the guestbook open** (and, in manual moderation, every message waits for the
  host): a host who does not want one unticks the box on the settings page. The host's event page gains a
  guestbook panel, where messages are read and decided on like photographs.
- **Additions to existing responses** (all optional for a client, none removed): `allowGuestbook` and
  `guestbookMaxLength` on the `event` of `POST /api/join`, `allowGuestbook` and `guestbookOnWall` in the event's
  settings, `messages` in the answer of `DELETE /api/events/:slug/guests/me` and `guestbook` in
  `GET /api/events/:slug/wall` (the published messages the room reads). A new `guestbook.changed` signal
  appears on the event stream. A phone or a wall left open across the upgrade ignores them until it is reloaded.
- **Migration 023, `audit_subject_guestbook`** (operator take-down of one message; only a `SITE_ADMIN=on` box offers that route, but the migration runs on every box): it rebuilds the append-only `audit_log` table to widen its subject-type list with `guestbook`. Every row, its sequence number and the three append-only triggers are carried over; on a very large log the copy takes a moment at boot. Take the usual backup first.
- **Nothing to set in `.env`.** The guestbook adds no variable; its ceilings (3 messages per guest, 500 per event)
  are fixed.

<!-- Best-of (spec 08): keep this block together; other changes of 3.5 add their own. -->

**Best-of, favourites (migration 020).** The first boot applies migration 020, which adds one
nullable column, `photos.highlighted_at`, and a partial index. Nothing is rewritten and no photo
changes. A host can now star a published photo (`F` on the moderation console) and download the
stars as a ZIP from the event page. A star disappears when the photo leaves the wall (hidden or
refused). An old admin tab keeps working, it simply cannot star.

**Best-of, the highlight video (migration 021).** The first boot also applies migration 021,
which adds the `highlight_reels` table (one row per event). The queue worker now also renders
the montage of an event's favourites when one is asked for, **after** any clip is transcoded and
one at a time; a host asks for one from the best-of panel. Five optional settings, all
with defaults that need no action: `REEL_ENABLED` (true), `REEL_MAX_PHOTOS` (60, at most 120),
`REEL_SECONDS_PER_PHOTO` (4, 2 to 8), `REEL_MAX_OUTPUT_BYTES` (150 MB) and `MAX_QUEUED_REELS` (2).
A finished montage counts against the event's quota and its client's, and is **not** in the backup:
it is made again on request.

<!-- photo book -->

**The photo book (PDF of the published album).** A host can ask for a PDF of the album. It adds
a migration (`022_album_books`: two tables and `clients.books_allowed`, nothing is rewritten)
and seven settings, all optional: `BOOK_ENABLED` (`true`; `false` turns the function off for the
box, read at boot), `BOOK_MAX_PHOTOS` (300), `BOOK_MAX_BYTES` (300 MB), `BOOK_TTL_DAYS` (7),
`BOOK_MAX_TOTAL_BYTES` (2 GB of finished books kept at once), `BOOK_MAX_WAIT_MINUTES` (10) and
`BOOK_MAX_PER_EVENT_PER_DAY` (3). Finished books live in `<MEDIA_ROOT>/.books/`, outside the event
folders and outside the backups: budget the disk for them.

**Per-client switch for the photo book.** `NEW_CLIENT_BOOKS_ALLOWED` (`true`, `false`, `1` or `0`;
absent means allowed) is the default a client created on a hosted box starts with, like
`NEW_CLIENT_CLIPS_ALLOWED`; the operator console shows it per client ("Photo books (PDF) allowed"). Existing clients keep the function on. On top of it, one event gets at most
`BOOK_MAX_PER_EVENT_PER_DAY` books in a rolling day.

## Upgrading to 3.6

3.6.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no
`BREAKING` section, and **nothing changes on an existing event until its host acts**. It applies **one
migration (024)**, adds public fields to the wall's read and makes the guests' phones ask the server every
twenty seconds while the event has missions. Back up with the version you run now
([above](#upgrading-with-docker)): the migration only goes forward, and going back is the restore of that
archive. Take the steps of [Upgrading with Docker](#upgrading-with-docker), or [without](#without-docker),
with `vX.Y.Z` as `v3.6.0`; the image is `ghcr.io/irony42/eventslide:3.6.0`. The sections below say what each
part of the release changes.

### Wall settings and the panel on the wall (specs 13, 14, 11 and 09)

- **No migration, nothing to set in `.env`.** Every setting lives in the `wall` group of the event's settings
  and defaults to today's behaviour: the layout chain and the eight-second slide, new photos first and tilt on,
  no send time, no souvenir counter, no new-photo signal, the invitation card visible at scale 1 in its usual
  corner, and no alternation of the wall and a large photograph. Nothing moves on an existing wall until the
  owner changes a switch on the settings page ("Wall display") or in the panel.
- **The panel on the wall (`R`) is for the owner**, signed in on the projector machine. A moderator or an
  anonymous wall has no bar, no panel and no DOM.
- **Additions to `GET /api/events/:slug/wall`** (optional for a client, none removed): `serverNowMs`,
  `layoutChosen`, `mixed` (`null` when off), `souvenirCount` (`null` unless the counter, the signal or the
  sound is on), `souvenirCounter`, `newPhotoSignal`, `freshLane`, `tilt`, `showTime` and `joinCard`. A wall left
  open across the upgrade ignores them until it is reloaded.

### Sound for each new photo (spec 12)

- **A sound for each new photo on the wall.** New and **off by default** for every event, old and new: nothing
  rings until a host turns it on. There is no migration; the three keys live in the `wall` group of the event
  settings, and `sound` is a new public field of the wall's read. The four sound files ship in the image
  (`web/public/sounds/`, CC0). No change to the content security policy.
- **Each screen needs a click.** A browser plays a sound only on a page where someone has clicked or pressed a
  key: activate each screen once (the speaker icon or `S`); a wall that reloads is silent until then.

### Timed photo challenge (spec 10)

- **One migration, `024_event_challenges`**, applied at boot on every box: a new, empty table. No existing row
  changes. It only goes forward, so take the usual backup first ([above](#upgrading-with-docker)); going back is
  the restore of that archive.
- **Nothing changes for an existing event.** A challenge exists only when a host launches one, from the
  missions list of the console; there is no setting to switch on and no challenge is ever started on its own.
- **Three new routes**, `GET`, `POST` and `DELETE /api/events/:slug/challenge` (a moderator or the owner), and a new
  public `challenge.changed` signal on the event stream. A wall or a phone left open across the upgrade ignores
  them until it is reloaded.
- **Nothing to set in `.env`.**
- **Additions to existing responses** (optional for a client, none removed): `serverNowMs` and `challenge` in
  `GET /api/events/:slug/wall` and in `GET /api/events/:slug/missions/mine`.
- **The wall**: while a challenge runs, a banner ("Photo challenge · 1:42" and the mission's sentence) takes the top centre,
  the layouts that fill the screen lay out below it, and the join card is held on screen. It goes ten seconds after
  the end. A wall with no challenge is drawn exactly as before.
- **The guests' phones**: while the host has set missions, the upload screen asks the server again every twenty seconds
  (about ten reads a second for 200 guests, jittered, only while the page is visible, and when the tab comes
  back) to learn whether a challenge started. A band "Challenge in progress" with a "Take up the challenge" button appears above the
  list and chooses the mission for the next photograph. No sound, no vibration, no notification; the screen of an event
  with no missions is unchanged and asks nothing more.

## Upgrading to 3.7

3.7.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no
`BREAKING` section. It applies **one migration (025)**, adds one runtime dependency (`mp4box`, loaded only
when a guest trims a video) and changes the look of the mosaic layout. Back up with the version you run now
([above](#upgrading-with-docker)): the migration only goes forward, and going back is the restore of that
archive. Take the steps of [Upgrading with Docker](#upgrading-with-docker), or [without](#without-docker),
with `vX.Y.Z` as `v3.7.0`; the image is `ghcr.io/irony42/eventslide:3.7.0`. The sections below say what each
part of the release changes.

### Trimming a video that is too long (spec 16)

- **One migration (025)**: two nullable columns on `clip_jobs` (`trim_start_ms`, `trim_end_ms`), `NULL` for every
  existing job. Back up first, as for any upgrade: the migration only goes forward.
- **Nothing to set in `.env`.** `MAX_CLIP_SECONDS` and `MAX_CLIP_BYTES` keep their meaning: the seconds now bound the
  part of a recording a guest keeps rather than the recording itself.
- **`POST /api/events/:slug/clips` accepts two optional fields**, `startMs` and `endMs` (a pair, in milliseconds
  from the start of the file sent), and answers `clip.trimInvalid`, `clip.tooShort` or `clip.tooLong` (`400`) for a
  range that is not valid. A client that sends neither behaves exactly as before; a phone left open across the
  upgrade keeps refusing a video longer than the limit until it is reloaded.

### Guestbook messages in the moderation console (spec 15)

- **No migration, nothing to set in `.env`.** The console gets a Photos | Messages switch (`?vue=messages`), on
  the desktop and on the phone console. On the event page the guestbook card becomes a summary with a link to
  the console; the full read-only list stays for an archived event.
- **`guestbook.changed` reaches both streams**: the public stream the wall reads, and the moderation stream the
  console reads. It carries no text, only the signal to read again.

### The wall: icon bar, settings drawer, portrait photos and mosaic (spec 17 and two fixes)

- **No migration, nothing to set in `.env`.** The owner's bar and the settings panel on the wall change their look
  (icon buttons, a drawer with a row of sections); the keys (`R`, `Space`, `F`) and the settings do not change.
- **The mosaic layout changes**: six equal cells, and the 2x2 hero tile is gone. A photo keeps the whole picture
  when cropping it to the cell would hide more than 30 % of it. A full screen portrait photo is no longer cropped.

## Upgrading to 3.8

3.8.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no
`BREAKING` section. It applies **one migration (026)** and makes every guest's phone read the challenge. Back up
with the version you run now ([above](#upgrading-with-docker)): the migration only goes forward, and going back
is the restore of that archive. Take the steps of [Upgrading with Docker](#upgrading-with-docker), or
[without](#without-docker), with `vX.Y.Z` as `v3.8.0`; the image is `ghcr.io/irony42/eventslide:3.8.0`. The
sections below say what each part of the release changes.

### A photo challenge with its own text (spec 18)

- **One migration (026)**: a nullable `challenge_id` column on `photos` and a partial index. It is `NULL` for every
  existing photo, and nothing is rewritten. Back up first, as for any upgrade: the migration only goes forward.
- **Nothing to set in `.env`.** A challenge no longer needs a mission: the host types its text when launching it.
  `POST /api/events/:slug/challenge` accepts `prompt` (and `missionId` becomes optional); the old body still works.
- **Answers are counted by challenge, not by mission.** A challenge that is running at the very moment of the
  upgrade loses the answers sent before it; a challenge lasts 30 minutes at most. A phone left open across the
  upgrade keeps the old behaviour until it is reloaded: its photographs do not answer the challenge.
- **Deleting a mission no longer stops a running challenge.**
- **Phones read the challenge on every event** (every twenty seconds while the page is visible), not only on events
  with missions.

### The guest upload pane folds (spec 19)

- **No migration, nothing to set in `.env`.** A "Fold" button folds the pane into a bar of at most 14 % of the
  screen; only that button folds it (scrolling never does). The selection is kept; a tap opens the pane again.

### The wall: arrows, challenge over the guestbook, switches, mixed phases

- **No migration, nothing to set in `.env`.** The arrow keys step through photographs and leave a guestbook card,
  a running challenge stays above the cards (and no new card comes while it runs), the drawer's switches read on
  and off at a glance, and the mixed wall changes phase at every boundary.

## Upgrading to 3.9

3.9.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no `BREAKING`
section. **No migration** (the last is still 026), no new environment variable. Take the steps of
[Upgrading with Docker](#upgrading-with-docker), or [without](#without-docker), with `vX.Y.Z` as `v3.9.0`; the
image is `ghcr.io/irony42/eventslide:3.9.0`.

### The brand logo on EventSlide's own screens

- **Nothing to set in `.env`.** The icon of the tab, of the installed app and of the iOS home screen changes (a
  phone that installed the app keeps the old one until it is reinstalled or the system refreshes it), the sign-in
  pages, the events list, About, the error page and the 404 show the lockup, and the host console header shows the
  mark. The guest pages and the wall are unchanged.

### Dependencies

- **`minimatch` 11 for `readdir-glob`** (Dependabot alert #44, not reachable from the product), patch bumps of
  `express-rate-limit`, `nodemailer` and `react-router-dom`, and a newer `node:24-bookworm-slim` digest. Nothing
  to do: they come with the image.

## Upgrading to 3.10

3.10.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no `BREAKING`
section. **No migration** (the last is still 026), four optional environment variables. Take the steps of
[Upgrading with Docker](#upgrading-with-docker), or [without](#without-docker), with `vX.Y.Z` as `v3.10.0`; the
image is `ghcr.io/irony42/eventslide:3.10.0`.

### A refused photo that a host could unblock stays in the guest's outbox

- **Nothing to set.** A photo refused for `event.quotaExceeded` or `client.storageFull`
  is no longer deleted from the phone: it is retried for up to 12 hours or the maximum number of attempts, since a
  host can raise a quota. A disk or memory failure while the server re-encodes a photo answers the new code
  `image.renderUnavailable` (500-class) and keeps the photo queued too. API clients that map error codes: add it
  to the table in [API.md](API.md).

### Upload deadlines

- **Nothing to set.** The web client ends a request that gets no answer after 30 seconds; a logo or venue photo
  upload has a 10-minute ceiling, and a photo upload ends after 60 seconds without progress. A reverse proxy with a
  shorter timeout than these still cuts first.

### Four per-account hourly limits can be set

- **Nothing to set in `.env`.** `INVITATION_RATE_LIMIT_PER_HOUR` (30), `VENUE_PHOTO_RATE_LIMIT_PER_HOUR` (10),
  `BOOK_REQUEST_RATE_LIMIT_PER_HOUR` (20) and `LOGO_RATE_LIMIT_PER_HOUR` (10) were fixed numbers in the code;
  they are now settings with the same defaults, each between 1 and 1000, so an installation that never mentions
  them behaves exactly as before. See [OPERATING.md](OPERATING.md).

## Upgrading to 3.11

3.11.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no `BREAKING`
section. It applies **one migration (027)** and adds no setting. Back up with the version you run now
([above](#upgrading-with-docker)): the migration only goes forward, and going back is the restore of that
archive. Take the steps of [Upgrading with Docker](#upgrading-with-docker), or [without](#without-docker), with
`vX.Y.Z` as `v3.11.0`; the image is `ghcr.io/irony42/eventslide:3.11.0`.

### A video clip filed under a mission

- **One migration (027, `clip_mission`)**, applied at boot: a nullable `mission_id` column on `clip_jobs` (with a
  partial index), `NULL` for every existing job. Nothing is rewritten. Back up first, as for any upgrade: the
  migration only goes forward.
- **Nothing to set in `.env`.** `POST /api/events/:slug/clips` accepts an optional `missionId`; a client that
  sends none behaves exactly as before, and a phone left open across the upgrade keeps sending clips untagged
  until it is reloaded.

### Each photo under the mission picked for it, and a quieter pending photo

- **No migration, nothing to set in `.env`.** A guest who picked photos under different missions and sent them in
  one go no longer sees them all filed under the last mission selected. `GET /api/events/:slug/photos/mine`
  returns `missionPrompt` and `answeredChallenge`, and "Your uploads" labels each photo with it.
- **A photo awaiting the host's approval shows in black and white**, slightly faded, instead of a colour negative;
  it takes its colours when published.

## Upgrading to 3.12

3.12.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no `BREAKING`
section. It applies **no migration** (the last is still 027) and adds no setting. Take the steps of
[Upgrading with Docker](#upgrading-with-docker), or [without](#without-docker), with `vX.Y.Z` as `v3.12.0`; the
image is `ghcr.io/irony42/eventslide:3.12.0`.

### One address for the moderation queue

- **Nothing to set.** `/admin/events/:slug/moderation` opens the phone's screen or the laptop's console by
  itself, and each screen has a button to the other. `/admin/events/:slug/moderation/mobile` still works and
  redirects there, so bookmarks and home-screen shortcuts on a host's phone keep working.

### The wall's invitation and the host's event page

- **Nothing to set.** The join QR takes a place of its own in each wall layout; the host's corner choice now
  applies to the spotlight only. The host's event page is reorganised around a "Now" card; what it prints
  is unchanged.

## Upgrading to 3.13

3.13.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no `BREAKING`
section. It applies **one migration** (028, `user_tours`: a new table, nothing existing is rewritten) and adds no
setting. Take the steps of [Upgrading with Docker](#upgrading-with-docker), or [without](#without-docker), with
`vX.Y.Z` as `v3.13.0`; the image is `ghcr.io/irony42/eventslide:3.13.0`.

### The guided tour of the event page

- **Nothing to set.** Every account is shown a short tour on its next visit to an event's page, once, remembered
  on the server. The "Guided tour" button replays it.

### Bounds that were missing

- **Nothing to set.** The server now cuts a request that takes longer to arrive than `UPLOAD_BODY_TIMEOUT_SECONDS`
  plus 60 s; an SSE stream and a ZIP export are not concerned. A reverse proxy's body timeout stays at least
  `UPLOAD_BODY_TIMEOUT_SECONDS`, as before.
- `POST /api/auth/password` can answer `429` after repeated wrong current passwords, and the host ZIP exports
  answer `429` or `503` with `Retry-After` past two at once per account or four on the box.

### Backups

- `backup` and `restore` refuse an archive placed inside the media root (or a media root or database inside the
  archive) and touch nothing. With the image's default layout (`/data/media` beside `/data/backups`) nothing
  changes; with a `--to` under `MEDIA_ROOT`, choose a directory beside it.

### Clips

- A clip declared above 60 frames per second is stored at 60. Clips already stored are not re-encoded.

## Upgrading to 3.14

3.14.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no `BREAKING`
section. It applies **four migrations** (029 `event_announcements`, 030 `event_purge_notices`, 031 `event_exports` and
`event_export_requests`, 032 `guestbook_voices`: new tables, nothing existing is rewritten) and adds eight optional settings
(`GUESTBOOK_VOICE_ENABLED`, `MAX_VOICE_SECONDS`, `MAX_VOICE_BYTES`, `EXPORT_ENABLED`, `EXPORT_TTL_DAYS`, `EXPORT_MAX_BYTES`,
`EXPORT_MAX_TOTAL_BYTES`, `EXPORT_MAX_PER_EVENT_PER_DAY`). The disposable camera ("Disposable camera", spec 23) adds
**no migration** (the last is still 032) and no setting: it is off on every existing event. Take the steps of [Upgrading with Docker](#upgrading-with-docker),
or [without](#without-docker), with `vX.Y.Z` as `v3.14.0`; the image is `ghcr.io/irony42/eventslide:3.14.0`.

### The guestbook's voice messages (spec 25)

- **One migration (032)**: a new table, `guestbook_voices` (one row per voice message, removed with its entry), with its
  indexes. Nothing existing is rewritten. Back up first, as for any upgrade: the migration only goes forward.
- **Three settings, all optional**: `GUESTBOOK_VOICE_ENABLED` (`true`; `false` turns voice messages off for the whole box,
  read at boot), `MAX_VOICE_SECONDS` (60, 10 to 180) and `MAX_VOICE_BYTES` (4 000 000, one upload). A message is stored as
  AAC mono in an MP4, made by the same `ffmpeg` as the clips: **a box with no `ffmpeg` offers no voice message and its
  `/api/ready` is unchanged**, as for video.
- **Off on every existing event**: `guestbookVoice.enabled` reads off for an event created before this version,
  so an upgrade opens no microphone on a room whose host was never asked, and does not change the privacy notice
  its guests have read. The **Mariage** template turns it on for the events created from it, and the host switches
  it from the settings page ("Voice messages"), where an address that is not https is flagged. Turning it on
  makes each guest read the notice once more before their next send, so turn it on before the evening.
- **Needs https and a microphone the browser grants.** A box served over plain `http://` on a local network offers
  no microphone: the button is absent and the guestbook stays as it was (`docs/INSTALL.md`). The response header
  `Permissions-Policy` now says `microphone=(self)` on the guest's pages and `microphone=()` on the console, the
  wall and the API: a reverse proxy that sets this header itself must not overwrite it with a blanket `microphone=()`.
- The disk a voice message occupies (a few hundred kilobytes a minute) is counted in the event's quota like a
  photograph, and the archive, the erasure and the purge carry it (`docs/OPERATING.md`).

### Guests save photographs from the feed (spec 24)

- **No migration.** The setting lives in the event's settings (`allowGuestSave`).
- **Off on existing events, on for new ones.** An event created before this version
  reads `allowGuestSave` as **off**, so an upgrade changes neither what a running event does nor the notice its
  guests have already read; a new event is created with it **on**, except from the "Conference" template. The host
  switches it on or off from the settings page. Switching it, either way, makes each guest read the privacy
  notice once more before their next photograph.
- **A new guest route**, `GET /api/events/:slug/photos/:photoId/save`, and three additive fields (`guestSaveEnabled` on
  `GET /wall`, `allowGuestSave` in the event's settings, `guestSave` in the privacy notice, present only when true). A
  phone or a wall left open across the upgrade ignores them until it is reloaded. **Nothing to set in `.env`**: the limits
  of the route are constants (see [OPERATING.md](OPERATING.md#guests-saving-photographs)).
- **The upgrade changes the revision of the notice only where the switch is on**, which is no event that already existed.

### Export before the purge: the date, the warning, the manifest (spec 22)

- **One migration (030)**: a new table, `event_purge_notices` (one row per event: the last warning threshold sent, and when),
  removed with its event. Nothing existing is rewritten. Back up first, as for any upgrade: the migration only goes forward.
- **Nothing to set in `.env`.** An album that is on a clock now shows its deletion date to its host (`purge` on
  `GET /api/events/:slug`), and **with `SMTP_URL` configured** its owners are written to 14, 3 and 1 day before (see
  [OPERATING.md](OPERATING.md#before-an-album-is-deleted)). Without it nothing is sent and nothing changes.
- **A fix to apply before the next offboarding.** A client being offboarded could not export its albums during the
  grace period: the suspension that comes with the offboarding answered `403 client.suspended`. It can now. A client
  suspended for any other reason is still refused. If you offboarded a client on 3.13 or earlier and its grace period is
  still running, it can export as soon as this version runs.
- The host's `album.zip` gains a last file, `MANIFEST.sha256`, and a clip that is corrupt on disk now aborts the download
  instead of being delivered. The purge's log lines gain `archive=…`.

### The verified archive of the album, on the box (spec 22)

- **One migration (031)**: two new tables, `event_exports` (one row per event) and `event_export_requests` (what the three-a-day
  ceiling counts), with their indexes, both removed with their event. Nothing existing is rewritten. Back up first, as for any
  upgrade: the migration only goes forward. (Numbers 029 and 030 are the announcements and the deletion warnings above.)
- **Five settings, all optional**: `EXPORT_ENABLED` (`true`; `false` turns the preparation off for the box, read at boot, and leaves the
  direct download), `EXPORT_TTL_DAYS` (7, 1 to 90), `EXPORT_MAX_BYTES` (10 GB, one archive), `EXPORT_MAX_TOTAL_BYTES` (12 GB, every archive
  made or in the making) and `EXPORT_MAX_PER_EVENT_PER_DAY` (3). An archive is a copy of the album kept in `<MEDIA_ROOT>/.exports/`,
  outside the event folders and the backups: **budget the disk for it**, and make sure an off-box backup that copies hidden folders skips it.
- Three routes under an event (`export` to ask and to read, `export.zip` to download; see [API.md](API.md#the-verified-archive-spec-22)),
  a `409 export.noRoom` / `413 export.tooLarge` / `429 export.dailyLimitReached` / `503 export.unavailable` family of refusals and one
  console-only signal (`export.changed`). The host's event page uses them (the deletion band and the archive button). Nothing changes for a box whose hosts do not ask: no archive is
  prepared by itself.

### The disposable camera: the reveal gate, the screens and the template (spec 23)

- **For a host**: a section "Disposable camera" in the event's settings (on or off, "Reveal at a set time" or no
  hour and the "Reveal now" button, "Shots per guest", "Film look"), a banner on the event page and
  in the console, and a "Disposable camera" template. The room's waiting wall, the guests' limited roll and the film
  look follow the same switch. Nothing of it shows on an event that does not turn the mode on.
- **No migration.** The mode lives in the event's settings JSON (`reveal`); an event written before it has no such key and
  is read as **off**, which is a read and not a rewrite. The mode is **off on every existing event**: nothing changes on
  a wall, a phone or a gallery until a host switches it on (the "Disposable camera" section of the event's settings, the
  console banner and the template; the API takes it too, see `docs/API.md`).
- **Nothing to set in `.env`.** No operator switch exists for it (`NEW_CLIENT_*` ceilings do not carry it) and
  `SITE_ADMIN` makes no difference.
- **An older web bundle** does not know the `reveal` blocks. On an evening whose host has turned the mode on, it would show
  the wall and the guests' feed **empty without saying why** until the reveal, and a guest's own photographs as ordinary
  ones. That is the price of upgrading the server during such an evening: reload the screens after the upgrade, or
  upgrade before the evening (the same advice as for any version).
- **What a public screen can no longer read before the hour**: the wall and the guests' feed (empty, with how many
  photographs wait), the podium, the reactions, the shared gallery (the link opens with an empty grid, no new error), the guest save route (`GET /photos/:id/save`,
  `404 photo.notFound` for everyone, the author included) and the bytes of somebody else's photograph. A host's ZIP, the moderation console, the best-of and the photo book are not
  public readers and are untouched.
- **A sealed voice book opens at the reveal** (spec 25 section 7). On an evening whose `reveal.enabled` is on, `guestbookVoice.sealed` lifts when the evening is revealed, by the hour or by the button, as it does when the event is closed. It is derived (`isVoiceOpen`), so `revealEvent` writes nothing and no stored event changes; with the mode off nothing differs. The "Disposable camera" template now also turns the voice book on and keeps it secret; an event already created is untouched. The console says "Kept secret until the evening is revealed" on such an evening, and "Open now" disappears once it is revealed.
- **The privacy notice** gains three clauses, present only when the mode is on (that the photographs are held back, how many
  poses, the film look): an event without the mode keeps its notice, its revision and the acknowledgements of its guests. A disposable evening
  says "no removal one by one" and "others may save" together; the clause order of the revision is guestbook, guest save,
  reveal, poses, film, voice, operator.
- `POST /api/events/:slug/reveal` is new, and `PATCH /settings` takes an optional `reveal` group.
- **The film look is a filter on the display only.** No byte changes: originals, the `display` and `thumb` variants, the ZIPs and
  every download are exactly what they were, and the shared gallery says so. An older web bundle simply shows the photographs
  as they are. On the wall the look is one CSS filter function, and only the spotlight pays for it (its zoom animates the
  filtered image): measured at 46 against 27 frames a second on a software-rendered machine, with the wall's own budget as
  the net (it gives up the zoom first). `tests/e2e/perf/film-look.spec.ts` is that measurement.

### Scheduled announcements on the wall (spec 21)

- **One migration (029)**: a new table, `event_announcements`, with its index. Nothing existing is rewritten. Back up
  first, as for any upgrade: the migration only goes forward.
- **Nothing to set in `.env`.** A wall that has no announcement answers exactly what it did before; `GET /wall`
  gains an optional `announcements` field only while an event is live and has one still to come.

## Upgrading to 3.15

3.15.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no `BREAKING` section. It
applies **two migrations** (033 `channels`, 034 `album_books_v2`: new tables and columns, and `album_books` rebuilt; nothing
else is rewritten) and adds eight optional settings (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_API_BASE_URL`, `TELEGRAM_MAX_FILE_BYTES`,
`MAX_QUEUED_CHANNEL_MEDIA_PER_EVENT`, `NEW_CLIENT_CHANNELS_ALLOWED`, `BOOK_PRINT_ENABLED`, `BOOK_PRINT_MAX_BYTES`,
`BOOK_MAX_MESSAGES`). Back up before upgrading, as for any release: the migrations only go forward. The event settings page
(sections, saved as the host changes it) needs nothing. Take the steps of [Upgrading with Docker](#upgrading-with-docker),
or [without](#without-docker), with `vX.Y.Z` as `v3.15.0`; the image is `ghcr.io/irony42/eventslide:3.15.0`.

### Messaging channels: photographs from a Telegram group (spec 27)

- **One migration (033)**: three new tables (`channel_bindings`, `channel_media_jobs`, `channel_cursors`) and three new
  columns with defaults (`guests.channel`, `guests.channel_sender_key`, `clients.channels_allowed`). Nothing existing is
  rewritten.
- A binding's "photos received" counter is not decremented by `/oublier`, and the conversation title is kept until the
  event purge.
- **Off everywhere.** The event setting `allowTelegram` reads off for every event, new or existing, and nothing is
  connected until a host turns it on and a bot token is configured.
- **Telegram needs a bot, and it is the one place the box calls out for photographs.** To offer it, create a bot with
  BotFather (`/newbot`), put its token in `.env` as `TELEGRAM_BOT_TOKEN` (**it is a credential**: never in `compose.yaml`,
  never in a log) and restart. Without the variable nothing changes: no poller, no worker, no outbound connection, and the
  panel says the box has no bot. With it, the box opens one long-poll connection to `api.telegram.org` (`getUpdates`); there is
  **no webhook** and no new public route. A token Telegram refuses turns the function off with a warning and the server still
  starts. One token is one instance: two boxes polling with the same token fight.
- **Optional settings**: `TELEGRAM_API_BASE_URL` (default `https://api.telegram.org`; a local Bot API server lifts the 20 MB file
  limit), `TELEGRAM_MAX_FILE_BYTES` (default 20 000 000) and `MAX_QUEUED_CHANNEL_MEDIA_PER_EVENT` (default 200).
- **One optional setting for a hosted box**: `NEW_CLIENT_CHANNELS_ALLOWED` (`true`, `false`, `1` or `0`; **absent means
  not allowed**, the opposite of `NEW_CLIENT_CLIPS_ALLOWED`) is the default a client created by the operator starts with.
  **Every client that already exists starts with it off**; the operator turns it on per client. An event with no client
  (a self-hosted box) is not concerned: its host's switch decides.

### The photo book v2 (spec 26)

The photo book of spec 26 (three styles, a choice of photographs, the guest book, a printer version). It breaks
nothing the policy above promises to keep.

- **One migration (034)**: `album_books` is rebuilt to hold the new options, the plan (ids and numbers only) and the
  printer version's size. A book made on 3.14 is kept as it is and reads as `classique`, every photograph, no guest book,
  no printer version. Back up first, as for any upgrade: the migration only goes forward.
- **Three settings, all optional**: `BOOK_PRINT_ENABLED` (`true`; `false` stops offering the printer version, a request
  for it is made without it), `BOOK_PRINT_MAX_BYTES` (734 003 200, the two printer files together: past it the version is
  dropped and the screen book is kept) and `BOOK_MAX_MESSAGES` (60, the most guest-book messages in one book).
- **The request body of 3.14 still works during 3.15**: `layout`, `showAuthors`, `showCaptions` is read as the
  `classique` style, every photograph, no guest book. A body that mixes the old and the new fields is `400 request.invalid`.
  `layout` is removed from the answer in 3.16; until then it is always `"one"`.
- **A new Photo book panel** on the event page: three style cards (the form opens on the one the wall's ambiance suggests), every photograph or a selection of about 60, 120 or 200, first names, captions, the guest book when it has written messages, the printer version, and the three downloads. It remembers the last book's choices. **Nothing to set in `.env`** beyond the three settings above; five languages.
- **The guest privacy notice gains a sentence** on an event with a guestbook ("The organiser may put your words, with your first name, in the evening’s photo book, which they may have printed."), and its revision gains `guestbookBook=print`: every guest of such an event reads the notice once more before their next photo or message. Events without a guestbook are unchanged.
- **Two new downloads**, `GET /api/events/:slug/book-print.pdf` and `book-cover.pdf`, for a book that has a printer version
  (see [API.md](API.md#the-photo-book-spec-04-spec-26)), and the `GET` answer gains the counts the form needs.
- **Going back to 3.14 is a backup restore.** The migrator refuses a database newer than the binary ("downgrading is not
  supported"), so after 3.15 has run the old version will not start on that data: follow [Going back](#going-back).
  Books are disposable (seven days) and are made again after the restore.

## Upgrading to 3.16

3.16.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no `BREAKING` section. It
applies **one migration** (035 `guest_invites`: a new table; nothing existing is rewritten) and adds one optional setting
(`GUEST_INVITE_RATE_LIMIT_PER_MINUTE`). Back up before upgrading, as for any release: the migrations only go forward. The
fifteen designs of the printed table cards need nothing. Take the steps of [Upgrading with Docker](#upgrading-with-docker),
or [without](#without-docker), with `vX.Y.Z` as `v3.16.0`; the image is `ghcr.io/irony42/eventslide:3.16.0`.

### Guest invitations (spec 29)

- **One migration (035)**: a new table, `guest_invites`, one row per event, with its unique token. Nothing existing is
  rewritten. Back up first, as for any upgrade: the migration only goes forward.
- **Owner routes** (`GET` and `PUT /api/events/:slug/guest-invite`, `POST …/enable`, `…/disable`, `…/rotate`). An
  invitation's token is stored in the clear, on purpose (the host must be able to show the link again; see ADR 0016), and
  the rows go with their event when it is purged.
- **A public page and route for guests**, `/i/<token>` and `GET /api/i/<token>` (and `GET /api/i/<token>/logo`): they
  answer one neutral "not available" for every cause, are never indexed, send no referrer, are not cached, and the token is
  masked in the access logs.
- **One optional setting**: `GUEST_INVITE_RATE_LIMIT_PER_MINUTE` (default 200, 1 to 6000), the budget of that page per
  client address. It is sized like `JOIN_RATE_LIMIT_PER_MINUTE`, for guests behind one venue's Wi-Fi.

## Upgrading to 3.17

3.17.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no `BREAKING` section. It
applies **no migration** (the last is still 035) and adds no setting. Take the steps of
[Upgrading with Docker](#upgrading-with-docker), or [without](#without-docker), with `vX.Y.Z` as `v3.17.0`; the image is
`ghcr.io/irony42/eventslide:3.17.0`.

### The host's console

- **Nothing to set.** The event page becomes a home page and a menu with one page per subject; every former panel has its
  own address under `/admin/events/<slug>/`, and the address of the event page itself does not change. Tell your hosts:
  the deletion of an event is now at the bottom of the album's page, and the invitations' text saves without a button.
- **One new read route** for the moderators of an event, `/api/events/:slug/book/preview` (a `GET`), the live preview of the
  photo book. It writes nothing and reads the published photographs at each call; it answers like the book itself when
  books are off (`BOOK_ENABLED`) or not allowed for the client.

## Upgrading to 3.18

3.18.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no `BREAKING` section. It applies **four migrations** (036 `guest_rsvps`: a new table, a set of columns on `guest_invites` for the replies' settings and one column on `event_memberships`; 037 `guest_households`: a new table; 038 `push_subscriptions`: a new table; 039 `rsvp_absent_notes`: one column on `guests` and one on `guest_rsvps`; nothing existing is rewritten) and adds five optional settings. Back up before upgrading, as for any release: the migrations only go forward. Take the steps of [Upgrading with Docker](#upgrading-with-docker), or [without](#without-docker), with `vX.Y.Z` as `v3.18.0`; the image is `ghcr.io/irony42/eventslide:3.18.0`.

### Guests' replies (spec 30)

- **Guests answer on the invitation's page** (`POST`, `GET`, `PUT`, `DELETE /api/i/<token>/rsvp`) and the host reads, corrects and exports the replies (owner routes under `/api/events/<slug>/rsvps` and `…/rsvp-form`). A reply holds a name, a number of people and, if the host asks, an allergy or diet (health data, seen only by the host): the retention sweep erases replies **30 days after the event closed or 60 days after the invitation's start, whichever comes first**, whatever the purge hold says.
- **The only public write nobody is signed in for**: a reply is reached by a private token the guest keeps (stored only as its SHA-256), the JSON body is capped at 8 KB, and the writes are limited per IP and per invitation.
- **One optional setting**: `GUEST_RSVP_RATE_LIMIT_PER_MINUTE` (default 30, 1 to 6000), what one address may write to the replies per minute. A second bucket of 300 a minute per invitation is not configurable. Raise it only if many guests answer from one address (a venue's Wi-Fi) and are refused with `429`.
- **Replies are off until a host switches them on**, event by event, and each host's page says when they will be erased.
- **Household links** (`/i/<invitation>#f=<token>`) carry their secret after the `#`, which a browser never sends: it is in no request and no access log. The routes under `/api/events/<slug>/households` are the owner's.
- **A guest who cannot come may leave a word** in the guestbook (`POST /api/i/<token>/absent-note`, the same limits as a reply). It always waits for the host's approval and goes with the reply when it is erased; migration 039 adds the column that ties them, and the guests made for these words are left out of every count of guests.
- No compose or reverse-proxy change: the variable is read like the others (`env_file`), and the logs never carry a name, a diet, a word or a token.

### Browser notifications for the host (Web Push, spec 30)

- **Off unless you set three variables**: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (a `mailto:` or an https address). Make the pair once with `npm run push:keys` (in the image: `node dist/ops/scripts/generateVapidKeys.js`) and put the three lines in `.env` or a secrets manager. **The private key is a credential** (it signs the token every push service sees): never in `compose.yaml`, never in the repository, never in a log. Setting only some of the three is refused at boot, naming the missing ones; a public key that is not the private key's is refused too. Changing the pair later switches every browser's notification off until the host turns it on again.
- **It is the one outbound connection this feature makes**, to the push service of the host's own browser (Firefox, Google, Microsoft or Apple), and only when a host turned the notification on. The box calls only the hosts of the allowlist (`*.push.services.mozilla.com`, `fcm.googleapis.com`, `*.notify.windows.com`, `web.push.apple.com`; `PUSH_ALLOWED_HOSTS` replaces the list), over https, to public addresses only, with no redirect followed and a 10 second limit. Nothing is sent but "3 new replies" and the event's address, encrypted: never a name, a diet or a word.
- **A firewall that blocks outbound traffic** must let the box reach those hosts on port 443, or the notifications simply do not arrive (the rest of EventSlide is unaffected, and a failed send is logged without the address).
- Migration 038 adds the `push_subscriptions` table (one row per browser, event and account); it goes with its event and with its account.

### The edge image

- **Nothing to do for production.** Every push to `main` now also builds `ghcr.io/irony42/eventslide-edge` (tags `main` and `main-<commit>`, signed), a separate package for a test box. The product image is still published only by a release; keep `ghcr.io/irony42/eventslide:3.18.0` in `compose.yaml`.

## Upgrading to 3.19

3.19.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no `BREAKING` section. It adds settings that are **off unless you set them**. It applies **three migrations**: 040 `household_named_replies_unshown` (withdraws the "Show my first name to the other guests" ticks that 3.18.0 stored for replies named as their household), then 041 `signup_requests` and 042 `host_mail_notices` (new tables and four new columns, nothing existing is rewritten); back up before upgrading, as for any release. Take the steps of [Upgrading with Docker](#upgrading-with-docker), or [without](#without-docker), with `vX.Y.Z` as `v3.19.0`; the image is `ghcr.io/irony42/eventslide:3.19.0`.

### Self-service signup (spec 31)

- **Four optional settings**, read and checked at boot: `SIGNUP` (`off` by default, `review` or `open`), `SIGNUP_MAX_PER_DAY` (50), `SIGNUP_RATE_LIMIT_PER_HOUR` (10) and `SIGNUP_NOTIFY_EMAIL`. With `SIGNUP` unset (`off`) the three public routes (`POST /api/signup`, `GET` and `POST /api/signup/confirm/:token`) answer `404 feature.unavailable`, `/api/about` says `features.signup: "off"` and nothing else changes. But **a malformed value of any of the four refuses the boot, even with `SIGNUP=off`** (a typo in `SIGNUP`, a ceiling out of range, an address that is not a single mailbox); a blank value counts as absent.
- **`SIGNUP=review` or `open` is refused at boot (exit 78)** without `SITE_ADMIN=on` and without both `SMTP_URL` and `MAIL_FROM`: with no relay there is no proof of address. `docs/adr/0018-self-service-signup.md` gives the reasoning.
- **A request is erased within 60 days** by the retention sweep (the timer, or `npm run purge` with `RETENTION_SWEEP_INTERVAL_MINUTES=off`): an unconfirmed one after 48 hours, a pending one after 30 days (one `signup.expired` line in the audit log), a refused one 30 days after the decision.
- **With `SIGNUP=open` the box checks its free disk space before opening an account**: it needs `MIN_FREE_DISK_BYTES` plus 5 GB for each client that still has an event or was created in the last 30 days, plus 5 GB for the newcomer. Below that, or when the space cannot be read, the request waits for the operator as in `review`.
- **Your reverse proxy must not log `/signup/confirm/*` or `/api/signup/confirm/*`**, which carry a one-time token (as for `/invite/*` and `/password/reset/*`), and must pass `/signup/confirm/*` and `/api/signup` through; the confirmation page and its API carry `Cache-Control: no-store`, `Referrer-Policy: no-referrer` and `noindex`, like an invitation's.
- **Welcome mail, only when `SIGNUP` is `review` or `open`**: the first owner of a space that has no member and no event yet gets one mail after accepting the invitation, written in the space's language, with the guides link (`SUPPORT_URL`) and `OPERATOR_CONTACT_EMAIL` as contact and reply address. It is sent only if the box can deliver mail and both of those are set (the boot logs a warning naming what is missing; `OPERATOR_CONTACT_EMAIL` needs `OPERATOR_NAME`); a failure never blocks the acceptance. With `SIGNUP=off` nothing is sent, as before.
- No compose change.

### Mail to the host (spec 32, ADR 0019)

- **Two optional settings**, read and checked at boot: `HOST_MAIL_NOTICES` (`on` by default, or `off`) and `MAIL_FOLLOWUP_MAX_PER_DAY` (`off` by default, meaning no ceiling, or a whole number of mails per UTC day, 1 to 100000). A malformed value refuses the boot; a blank one counts as absent.
- **A box with no mail relay (`SMTP_URL` and `MAIL_FROM`) changes nothing**: no mail is sent and nothing is noted.
- **A box with a relay will send new mails to the hosts from a later version**: the follow-up mails (the replies' calendar and the life of an event) can be switched off for the whole box with `HOST_MAIL_NOTICES=off`, and each account can switch its two families off from its own page. **The security mails of an account and the warning before the guests' replies are erased cannot be switched off.** In this version nothing sends them yet: the settings, the tables and the account's two switches (`GET` and `PUT /api/me/mail-preferences`, and `features.hostMail` in `/api/about`) are the groundwork.
- **`MAIL_FOLLOWUP_MAX_PER_DAY`** is the box's daily count of mails against your relay's free quota. Every mail counts, but only the follow-up mails (and, later, an operator's announcements) wait for the next pass when the ceiling is reached. The daily counts are kept 7 days and erased by the retention sweep (the timer, or `npm run purge`).
- Migration 042: the table `event_mail_notices` (which notice was already served for an event, no personal data, it goes with its event), `mail_daily_counts`, two switches on `users` (both on) and two columns on `event_memberships` (the daily summary of replies, off).
- No compose or reverse-proxy change.

## Upgrading to 3.20

3.20.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no `BREAKING` section. It applies **one migration**, 043 `host_announcements` (two new tables, nothing existing is rewritten), and adds no setting: `HOST_MAIL_NOTICES` and `MAIL_FOLLOWUP_MAX_PER_DAY` came with 3.19.0 and only take effect now. A box with a working mail relay starts writing to its hosts (below); back up before upgrading, as for any release. Take the steps of [Upgrading with Docker](#upgrading-with-docker), or [without](#without-docker), with `vX.Y.Z` as `v3.20.0`; the image is `ghcr.io/irony42/eventslide:3.20.0`.

### Fixed: `SIGNUP=open` held every signup when the database has a small disk of its own

- In 3.19 the signup disk guard asked **every** disk for `MIN_FREE_DISK_BYTES` plus 5 GB per client reserving room plus 5 GB, the database's disk included. On a box whose database sits on a small volume (the hosted one: 10 GB), no signup could pass, so `open` behaved like `review` and every request waited for the operator. The 5 GB a client is promised are photographs: they are now reserved on the **media disk only**, and the database's disk only keeps `MIN_FREE_DISK_BYTES`, as for any upload. Nothing to change in your configuration.

### Mail to the host (spec 32, ADR 0019)

3.19.0 only laid the groundwork (the settings, the tables and the account's two switches). The mails themselves arrive with 3.20.0; each line below is what a box with **a working mail relay** (`SMTP_URL` and `MAIL_FROM`) starts doing when it is updated, and a box with no relay changes nothing (no mail is sent and nothing is noted).

- **The warning before the guests' replies are erased**: 7 days and 1 day before, to the active owners of an event that holds at least one reply, only between 08:00 and 21:00 in the invitation's zone (`Europe/Paris` without one). It has no switch and ignores `HOST_MAIL_NOTICES`, like the warning before a purge. It carries the date and the number of replies, never a guest's text.
- **Security mails of an account, always** (no switch, `HOST_MAIL_NOTICES` does not stop them): the password changed or reset, the second factor turned on or off, the recovery codes renewed, the account disabled or enabled by the operator, the account deleted. They are written in the language of the account's oldest space (French without one), carry no token, address, IP or device, and the first five carry a link to `/password/forgot`. The forced first change of a password (an invitation's, the bootstrap owner's) sends nothing. **An account whose address does not exist (`admin@localhost`) makes the relay bounce them**: give it a real address.
- **Follow-up mails of the replies**, which `HOST_MAIL_NOTICES=off` stops for the whole box and each account can switch off (the "replies" switch): a reminder three days before the deadline while households of the guest list have not answered, the summary once the deadline stopped the replies, a notice when every place is taken, and **a daily summary the owner ticks event by event** (off until ticked).
- **Mails about the life of an event**, which `HOST_MAIL_NOTICES=off` stops for the whole box and each account can switch off (the "events" switch): the archive, the photo book or the highlight film is ready or could not be made (only when it took **more than two minutes**, to the owner who asked for the archive, else to the owners; **not retried** if the day's ceiling is full, the log says so); **after the party** (12 hours after the event's closing, once, with the figures of what was published and the day the album will be deleted); **the wall closes within 24 hours** (the end of the space's opening time, unless a closing the host scheduled comes first); and **somebody accepted the invitation to moderate** (to the account that wrote it, if it still owns the event). Nothing a guest wrote is in them.
- Outside 08:00 to 21:00 in the invitation's time zone (Europe/Paris without one) a notice of the sweep waits for the next pass (the mail about a long job and the one about an accepted invitation leave at once). A notice that is no longer worth sending (a summary of replies already erased, a "full" notice for a house that has been full for weeks) is **noted without being sent**: the first run after the update mails nothing about the past.
- **The account menu entry is now "Security and e-mails"** and the page carries an "E-mails" section with the two switches (the guests' replies, the life of your events) and a sentence saying what is always sent. A box that writes to nobody (no relay, or `HOST_MAIL_NOTICES=off`) shows no section and, with no second-factor key either, no entry.
- **The operator's acts can tell the host** (take-downs, the suspension, resumption and end of a client's engagement): the console's dialogs carry "Tell the host" (ticked) and "Reason for the host"; the operator routes (`POST /api/site/clients/:clientId/suspend` and the others) take the optional `notifyHost` and `hostReason` (absent `notifyHost` means yes, so **an existing script now writes to the host unless it sends `notifyHost: false`**). Needs a relay; no switch, `HOST_MAIL_NOTICES` does not stop it, and no link or guest content is in it. Set `OPERATOR_CONTACT_EMAIL` to give the host an address to answer.
- **The operator can write to every host** (a change of terms, of a sub-processor, the end of the service): **migration 043** adds `host_announcements` and `host_announcement_deliveries`, the console gets an "Announcements" page (`/admin/site/announcements`: subject, text, optional https link, preview, number of accounts, confirmation with the second factor), and a route read and written at `/api/site/announcements` exists (the write answers `202`: nothing is sent yet, and the same words twice within ten minutes are refused). The mails go out by batches, a pass sending until `MAIL_FOLLOWUP_MAX_PER_DAY` refuses (a day that is full holds the rest back to the next) or two minutes are over, once per address, from the retention sweep. Needs a relay. The record of who was reached is erased 30 days after the end, the text after 365 days.

## Upgrading to 3.21

3.21.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no `BREAKING` section. It applies **two migrations**, 044 `invite_practical_info` (two columns on `guest_invites`) and 045 `event_preparation` (a new table, an `is_test` column on `photos` and `guests`, and the photo-digest index rebuilt as a partial one); nothing existing is rewritten. It adds no setting. Back up before upgrading, as for any release. Take the steps of [Upgrading with Docker](#upgrading-with-docker), or [without](#without-docker), with `vX.Y.Z` as `v3.21.0`; the image is `ghcr.io/irony42/eventslide:3.21.0`.

### Signup in one mail (spec 37, ADR 0021)

- **Nothing to set.** On a box with `SIGNUP=open`, the page the confirmation mail leads to now takes a name and a password and opens the space in the same request; the invitation mail that used to follow is no longer sent on that path. The mail's text says so. `SIGNUP=review` and `SIGNUP=off` behave as before.
- A confirmation link mailed before the update still works for its 24 hours and opens the new form. "I would rather get a link by e-mail" on that page keeps the old path (an invitation by mail).
- `POST /api/signup/confirm/:token` takes an optional body; without one it behaves as in 3.20. See [docs/API.md](API.md).

### The preparation checklist and the dress rehearsal (spec 38, ADR 0022)

- **Nothing to set.** A draft event's page shows the "Preparation" checklist to its owner; its ticks come from what the box records (a changed look, a moderator who joined, the wall seen on a screen for 15 seconds, the test photo served to the wall) or from what the page reports (the print dialog opened, "Keep this one", "Keep this setting").
- **A draft's wall is served only while a rehearsal is open**, without the join code, and answers the same `404` as before otherwise. The guests' photo feed never receives the test photo; only the wall display asks for it.
- The test photo and the test guest are erased when the host confirms or abandons, after 20 minutes, when the event opens, and at start-up. A backup taken during a rehearsal carries them; the start-up sweep erases them after a restore.
- The rehearsal guest gets its own short-lived cookie, `es_guest_test` (20 minutes); the usual `es_guest` is never touched.

### Remove from the screen (spec 39)

- **Nothing to set.** `PATCH /api/events/:slug/photos/:photoId/status` accepts an optional `ifStatus`: when the photo is no longer in that status the answer is `409 moderation.statusChanged` and nothing changes. The new "Undo" sends it, so it never republishes a photo someone else refused or hid. A script that does not send it behaves as before.
- `GET /api/events/:slug/moderation?status=published&by=published` lists the published photos newest publication first.

### Practical information on the invitation (spec 33, ADR 0020)

- **Nothing to set.** Migration 044 adds the blocks and the "address only for those who come" switch; an invitation without them shows what it showed in 3.20.

## Upgrading to 3.22

3.22.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no `BREAKING` section. It
applies **four migrations** (046 to 049, below) and adds **five settings**, all optional. Take the steps of
[Upgrading with Docker](#upgrading-with-docker), or [without](#without-docker), with `vX.Y.Z` as `v3.22.0`; the image is
`ghcr.io/irony42/eventslide:3.22.0`.

### Four migrations (046 to 049)

- 046 adds `event_wall_remote` and `event_announcements.ended_at` (the wall remote), 047 adds
  `event_preparation.invitations_declined_at` ("No invitation"), 048 widens the language `CHECK` of `guest_invites` and
  `signup_requests` to Dutch and Brazilian Portuguese (both tables are rebuilt with every row copied, and
  `clients.mail_locale` is added and filled from `locale`) and 049 adds the three hosts' feedback tables. They run at
  start-up and rewrite no existing data. Back up before upgrading, as for any release.

### Only `/api` has a session

- `es_session` is no longer set on the app's files and pages, only on `/api`. Nothing to change unless a proxy rule or a
  check reads that cookie on `/` or on a static file.
- `PUT /events/:slug/logo` and `PUT /events/:slug/venue-photo` now take a slot of a pool of 4 uploads for the box and 2
  per event (`429 upload.busy`) and obey `UPLOAD_BODY_TIMEOUT_SECONDS` (`408 upload.timedOut`).

### `SIGNUP=open`: the disk guard's headroom is a setting (`SIGNUP_DISK_HEADROOM_CLIENTS`)

- 3.21.2 replaced the 5 GB set aside per client with a fixed headroom: the media disk needs `MIN_FREE_DISK_BYTES` plus 5 GB × 4, whatever the number of clients (see its [CHANGELOG entry](../CHANGELOG.md)). 3.22 makes the 4 a setting, `SIGNUP_DISK_HEADROOM_CLIENTS`: how many clients may fill their 5 GB at once before you grow the disk. It takes a whole number from 1 to 1000, anything else refuses the boot, and it defaults to **4**, so a box that sets nothing keeps the 3.21.2 rule (23 GB with the default 3 GB minimum).
- Set it higher on a box whose clients are not capped by `NEW_CLIENT_MAX_TOTAL_BYTES`, or that hosts many events on the same evening. With more clients filling up than the headroom covers, the upload guard refuses photographs under `MIN_FREE_DISK_BYTES` as before: the disk does not fill.

### A ceiling on the guests of an event (`MAX_GUESTS_PER_EVENT`)

- Anyone holding a join code could mint guest identities without limit by joining with no cookie. A new device is now refused with `409 event.guestsFull` once the event holds `MAX_GUESTS_PER_EVENT` guests (revoked ones do not count, so a host recovers from a flood by revoking it). It takes a whole number from 10 to 1000000 and defaults to **10000**, far above any room; a box that sets nothing needs no action. A device that already joined keeps joining after the ceiling.
- One address may also create at most 500 guests an hour per event (`429 rate.limited` beyond it; a re-join does not count). Not configurable. `guest.joined` no longer reaches the public wall stream, only the host's console.

### The hosts' feedback (spec 43, ADR 0025)

- **Off unless you switch it on.** A box that sets nothing changes nothing: no card, no mail, no route (`/api/me/feedback` answers `enabled: false`, the others and the operator's page `404`). Migration 049 adds three tables (`host_feedback`, `host_feedback_asks`, `host_feedback_mailed`); there is nothing to back up or convert.
- `HOST_FEEDBACK=on` asks the owner of a client for an opinion once an evening is finished (10 photographs or more from its guests, closed or quiet for 4 hours), with one mail per account, ever, and shows the operator what was written (`/admin/site/feedback`). It **requires `SITE_ADMIN=on`** and `HOST_FEEDBACK_SITE`, or the boot is refused.
- `HOST_FEEDBACK_SITE` is the name of the site where a feedback may be published, as the host reads it in the consent box (`eventslide.fr`). One line of 1 to 100 characters.
- `FEEDBACK_NOTIFY_EMAIL` is where the operator is told of a new feedback and of a published one taken back (in French). Optional; it **requires `SMTP_URL` and `MAIL_FROM`**. Without it the operator reads the page.
- The mail that asks follows the host-mail rules of spec 32 (`HOST_MAIL_NOTICES`, the account's "life of my events" switch, the day's budget, quiet hours): with `HOST_MAIL_NOTICES=off` the card is still shown, no mail is sent.
- Erasing an account, an owner's client or a feedback deletes what was never published and leaves, for a published one, a trace with no author, text or signature, so the operator can take it off the site.

### Two answers of the API changed (UX pass of 07/12)

- `POST /api/join` answers `404 event.notOpenYet` for the code of a **draft** (with `details.opensAt` when the host scheduled an opening), where it answered `event.notFound`. Every other refusal is unchanged and still identical. A script that treats only `event.notFound` as "no such event" should accept the new code too. See [docs/API.md](API.md).
- The push key route (`/api/push/key`) answers `200 { "publicKey": null }` when push is off, instead of `404`; it still answers `401` without a session. Nothing to set.

## Upgrading to 3.23

3.23.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no `BREAKING` section. It
applies **no migration** (the last is still 049) and adds no setting. Take the steps of
[Upgrading with Docker](#upgrading-with-docker), or [without](#without-docker), with `vX.Y.Z` as `v3.23.0`; the image is
`ghcr.io/irony42/eventslide:3.23.0`.

### Four festive ambiances

- **Nothing to set.** "Appearance" offers four more ambiances ("Christmas Eve", "Snowflakes", "Midnight",
  "Champagne"). An event keeps the ambiance it has; nothing changes until a host picks one of the new ones.

### An unhandled promise rejection no longer restarts the server

- A rejected promise nobody awaited used to exit the process, so the container restarted. The server now logs an
  `error` line, `unhandled rejection`, with its stack and a running `count`, and keeps serving. An uncaught exception
  still exits. If your monitoring relied on the restart, alert on that line (an alert that counts `error` lines already
  catches one that repeats).
- The video encoder now leaves one core free (`-threads` is the core count minus one, at least one), and SQLite's
  `PRAGMA optimize` runs once a day and at shutdown. Nothing to set.

## Upgrading to 3.24

3.24.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no `BREAKING` section. It
applies **no migration** (the last is still 049) and adds three optional settings, each with a default that needs no
change: `MAX_CONCURRENT_CLIP_UPLOAD_REQUESTS`, `MAX_CONCURRENT_CLIP_UPLOAD_REQUESTS_PER_EVENT` and
`MAX_CONCURRENT_PHOTO_PROCESSING`. Take the steps of [Upgrading with Docker](#upgrading-with-docker), or
[without](#without-docker), with `vX.Y.Z` as `v3.24.0`; the image is `ghcr.io/irony42/eventslide:3.24.0`.

### Photograph uploads are staged on disk

- A photograph used to be held in memory from its first byte to the answer. It now streams to a file under
  `MEDIA_ROOT/.uploads` while its request arrives (where clips and voice messages already went) and is read back one
  file at a time when its turn comes. A request removes what it staged on every way it can end while the process lives;
  the directory is emptied at boot.
- **Nothing to set.** What it costs is disk under `MEDIA_ROOT`: up to 150 MB per request in flight.
  `MIN_FREE_DISK_BYTES` is checked once, when a request is admitted, and does not reserve room for those already
  admitted. The logo and the venue photograph are unchanged.

### Clips no longer wait behind photographs

- A phone clip takes two to five minutes to arrive on venue Wi-Fi and held an upload slot for all of it, so one
  guest's clip could answer `429 upload.busy` to every photograph of the event for as long. Clips now have a bucket of
  their own: a clip in flight never takes a photograph's slot and a photograph never takes a clip's. Voice messages
  stay in the photographs' bucket. The per-minute limits are unchanged.
- **Nothing to set, and no migration** (the last is still 049). `MAX_CONCURRENT_CLIP_UPLOAD_REQUESTS` and
  `MAX_CONCURRENT_CLIP_UPLOAD_REQUESTS_PER_EVENT` are optional whole numbers (1 to 1000; blank is absent). With the
  clip total absent, the clip pair is the photo pair as it resolves: a box that set nothing, or only the photo pair
  (`MAX_CONCURRENT_UPLOAD_REQUESTS=4` and `..._PER_EVENT=3`), gets 4 and 3 for clips too. With the clip total set and
  the per-event figure absent, the per-event figure is the photo one but never the last slot (unless the total is 1):
  a clip total of 2 gives 2 and 1, a clip total of 16 with the photo pair at 4 and 3 gives 16 and 3. A per-event
  figure above the clip total refuses the boot.
- **Memory.** A clip streams to disk while it arrives, then the handler reads the staged file once, up to
  `MAX_CLIP_BYTES` (80 MB by default). The worst case is now the photographs in process (the gate below, 2 by default)
  times one photograph being decoded (the ~200 MB `compose.yaml` already carried) plus the clip slots times
  `MAX_CLIP_BYTES`: at the defaults 2 x 200 MB + 4 x 80 MB = 720 MB, and about 970 MB with the process (~100 MB) and one
  clip transcode (~150 MB), under the 2 GB `compose.yaml` gives the container. Before, the same four slots were shared, so
  only one kind could fill them. These are estimates for ordinary photographs, not measurements: unshrunk 48-megapixel
  photographs measured 1 324 MB on their own with the gate at 2 (see below). If your container has less memory, lower
  `MAX_CONCURRENT_CLIP_UPLOAD_REQUESTS`, and `MAX_CONCURRENT_PHOTO_PROCESSING` to 1.

### Photographs are processed two at a time, whatever the number of uploads

- Reading a photograph and rendering its three sizes occupy one of the four threads of Node's pool, which every file read
  shares. Measured on the hosted box on 09/12/2026 (2 vCPU, container limited to 2 GB, one photograph per request as the
  web app sends them, 2560 px, about 0.9 MB): 58 photographs a minute with 2 uploads at once, 64 with 24, but from four
  at once a stored picture (what the projected wall reads) waited 1.7 s at the 95th percentile, 8.9 s with 24, and
  `GET /api/ready` exceeded the container healthcheck's 5 s from six. Peak memory followed the number of uploads
  (unshrunk 48-megapixel photographs: 937 MB with 1 at once, 1 215 MB with 2, 1 826 MB with 4). Those figures were taken
  before the gate below. With it (11/12/2026, same box, 4 to 24 uploads at once): 60 to 61 photographs a minute, a stored
  picture read in 100 ms at most and `GET /api/ready` answered in 47 ms at most (95th percentile), and 1 324 MB with 8
  unshrunk 48-megapixel uploads at once.
- A process-wide gate now lets at most `MAX_CONCURRENT_PHOTO_PROCESSING` photographs be read and rendered at a time, first
  come first served, **per file**: a request of twenty photographs takes its turn twenty times and other requests
  interleave. The web route and the Telegram worker share the one gate. A request still holds its upload slot while it
  waits, so a guest sees a slower answer (the web app waits up to 3 minutes for it once the last byte has left), not a refusal. The upload slots (`MAX_CONCURRENT_UPLOAD_REQUESTS`) now
  bound only what arrives, and can be raised without multiplying decodes: memory for photographs is the gate times one
  decode, no longer the slots times one decode. The logo, the venue photograph and the book are not behind the gate.
- A photograph upload is refused at admission, `429 upload.busy` with `Retry-After: 20`, while twice
  `MAX_CONCURRENT_UPLOAD_REQUESTS` requests are already waiting at the gate (8 by default; the web app waits and sends
  again). The unit is a request, whatever its number of files. It bounds the requests whose client hung up after sending its body: their slot is free, their work goes on.
  Nothing to set: the bound follows `MAX_CONCURRENT_UPLOAD_REQUESTS`.
- **Nothing to set, and no migration.** `MAX_CONCURRENT_PHOTO_PROCESSING` is an optional whole number, 1 to 16; blank or
  absent is 2. Why 2: it leaves two of the four threads to file reads. A larger value needs `UV_THREADPOOL_SIZE` raised
  too and memory for that many decodes (the ~200 MB each of `compose.yaml` is a bound, and 48-megapixel photographs
  measured above it); 1 is the safest on a box with little memory. Every other default is unchanged.
- **Raising the upload slots no longer freezes the wall or multiplies decodes in memory**, and stays optional.
  Measured on the hosted box on 11/12/2026, up to `MAX_CONCURRENT_UPLOAD_REQUESTS=12` and `..._PER_EVENT=10` and no
  further: ten uploads at once on one event, no refusal, a stored picture read in 100 ms (95th percentile); sixteen at
  once, ten in flight and the others answered `429 upload.busy` until a slot frees. More slots do not process more
  photographs a minute (the processor is the limit): they turn refusals into waiting, about 10 s per photograph with
  ten at once on that box. The queue's bound and the disk the staged files may take grow with the slots (24 requests
  waiting at 12 slots).

## Upgrading to 3.25

3.25.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no `BREAKING` section. It
applies **one migration**, 050 (`wall_moment`: three nullable columns on `event_wall_remote`, where the host's moment
is kept), and adds no setting. Take the steps of [Upgrading with Docker](#upgrading-with-docker), or
[without](#without-docker), with `vX.Y.Z` as `v3.25.0`; the image is `ghcr.io/irony42/eventslide:3.25.0`.

### The QR alone in the full-screen layout, by default

- A new wall setting, "In full screen, the QR alone without the text", is **on for every event, existing ones
  included**: an event stored before it reads on, and only a host who unticks it turns it off. In the "Full screen"
  layout, the one an event uses until it picks another, the corner card then shows its QR and nothing beside it. The other layouts and the empty wall keep their words.
- **Nothing to set.** Tell the hosts who project the "Full screen" layout: the box is in the wall settings and in the
  QR part of the wall's panel.

### Special moments are on by default

- "Special moment" (under the ambiances, in "Appearance") is on for every event. A wall in "Midnight" or "Champagne"
  counts down at midnight on 31 December, "Christmas Eve" and "Snowflakes" greet Christmas at midnight on 24
  December, "Spellbound" strikes midnight on 31 October and "Love letter" plays at midnight on 14 February, by the
  clock of the machine that shows the wall, while its slideshow runs (not while it is paused from the remote). Five other ambiances add a button to the screen remote.
- **Nothing to set.** An event whose host does not want it unticks "Special moment"; the remote then offers no moment.

### An animated decor on walls and phones

- Every ambiance but "Custom" now draws a moving decor behind the wall's photographs and, lighter, on the guests' join
  and upload pages. When the projecting machine cannot keep up, the wall gives the moving decor up first and keeps the
  ambiance's still ornaments; a machine set to reduce motion keeps a still decor. "Christmas Eve" keeps one garland
  instead of two, and "Wedding" has a fine double frame instead of its corner ornaments.
  Guests download each ambiance's decor only when their event uses it.
- **Nothing to set.** There is no switch to turn the decor off: a weak projecting machine sheds it by itself.

## Upgrading to 3.26

3.26.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no `BREAKING` section. It
applies **six migrations**: 051 (`site_metrics_daily`: one row a day with the media disk's used and free bytes, and an
index on `clip_jobs` for the server monitor), 052 (`guest_mails`: four new tables, six columns on `guest_invites` and
one on `mail_daily_counts`; nothing existing is rewritten), 053 (`guest_recover_links`: one new table, the recovery
links of a reply), 054 (`guest_mails_unsent`: two columns on `guest_invites`), 055 (`signup_origin`: a column on
`signup_requests` and a small counters table) and 056 (`co_host_role`: `event_memberships` is rebuilt to accept the
co-organiser role, and a column is added to `account_tokens`). It adds **two optional settings**, `GUEST_MAILS` and
`GUEST_MAIL_MAX_PER_DAY`, both off unless you set them. Back up before upgrading, as for any release. Take the steps of
[Upgrading with Docker](#upgrading-with-docker), or [without](#without-docker), with `vX.Y.Z` as `v3.26.0`; the image
is `ghcr.io/irony42/eventslide:3.26.0`.

### Going back: two things stop 3.25 from reading the data

- **Migration 056 only goes forward, like every migration.** It rebuilds `event_memberships` to accept the `cohost`
  role and adds a column to `account_tokens`; an older image cannot read a database that holds a co-organiser, so going
  back means restoring the backup taken before the upgrade.
- **Do not roll back to 3.25 while a photo book uses a 3.26 style, template or design choice.** The stored JSON of a
  book is read through strict schemas, so a 3.25 server refuses a row that carries a design choice, a new style or a new
  page template, and the book (and the page that lists it) fails to load. Restore the backup taken before the upgrade,
  or delete those books first (a host can delete a book from the book page; a book is rebuilt on request). The browser
  side needs nothing: the list of styles only grows, so a page left open on the old list is fine; a new page talking to
  an old server gets `400` on a style it does not know, and the server is upgraded first.

### A Statistics page and a server monitor for the operator (spec 44)

- On a box with `SITE_ADMIN=on`, the operator console has a **Statistics** page. Its first card, **Server**, shows the
  room on the disks, the memory, the load, what is busy and what the services did, refreshed every ten seconds, with two
  24-hour curves. The curves are kept in memory and start again at every restart; the only history kept is the disk's,
  one reading a day (migration 051).
- **Nothing to set.** Memory against its ceiling needs cgroup v2 in a container; without it the card shows the
  process's memory and no ceiling. The diagnostic and the activation funnel moved from the "Clients" page to the
  Statistics page. The page's other parts (Activity, Languages, Events, Albums, Clients and accounts, Journey) and
  a "client's figures" card on each client's page read what the box already holds.
- `GET /api/site/stats?period=7d|30d|90d|all` answers counts, sizes and instants (what was received, in which
  language, how big the evenings were, how albums and accounts stand), and `GET /api/site/activation` accepts `7d` too.
  `GET /api/site/server` is the server monitor and `GET /api/site/clients/:clientId/stats` the figures of one client.
  **No setting.**
- Three refusals are now counted per event and day: the box busy, a file too large, a quota full. So is the language a
  guest's phone showed when they arrived (a new guest only, nothing stored on the guest). These figures **start at zero
  on the day you upgrade**, so the language of the guests reads "not counted yet" until the first arrival, and a period
  that reaches back before it is short. They go with the event when it is purged.
- The day and the hour of the charts are those of the box's time zone (`TZ` of the container; UTC when it sets none).

### Mails to the guests (spec 45, ADR 0030): off until you turn them on

- **`GUEST_MAILS`** (`off` by default, or `on`) and **`GUEST_MAIL_MAX_PER_DAY`** (`off` by default, meaning no ceiling
  of its own, or a whole number of mails to guests per UTC day, 1 to 100000) are read and checked at boot; a malformed
  value refuses the boot and a blank one counts as absent. **A box that sets neither sends no mail to guests**: no field, no
  route, no guest mail, and the migrations' tables stay empty.
- **Before you turn it on:** an address per reply is **a new personal datum**, kept in clear and erased with the reply,
  never shown to the host. Say so in your privacy policy first. It needs a working relay (`SMTP_URL`, `MAIL_FROM`);
  without one nothing is offered. **`GUEST_MAIL_MAX_PER_DAY` is the guests' own daily ceiling**: set it **lower** than
  `MAIL_FOLLOWUP_MAX_PER_DAY` so the hosts' mails keep their place under your relay's quota; **a boot with both set and
  the guests' ceiling at or above the hosts' is refused**.
- Switched on, a guest may give an optional address with a reply and receive up to nine kinds of mail about it: the
  receipt, a link to find the reply again ("Get my link"), a place freed on the waiting list, a change of hour or venue,
  the day before, a nudge to a "maybe", the album, a cancellation and its reversal. Every mail carries a "Stop receiving
  e-mails" link. The host sees a switch, a count and an envelope, never an address.
- **Migrations 052 to 054 hold it.** 052 adds the tables that keep, per reply, the optional address
  (`guest_rsvp_contacts`), the ledger of the mails written to guests (`guest_mail_notices`) and the counters that bound
  them (`guest_mail_throttle`), and the columns where an invitation keeps its switch, the details last mailed and its
  cancellation. 053 adds `guest_recover_links` (up to three recovery links per reply, indexed on the reply and the
  event; it goes with the reply and the event); the two `recover_*` columns of `guest_rsvp_contacts` (052) stay and are
  unused. 054 adds two columns to `guest_invites`: `unsent_guest_mails` (how many mails to guests could not leave in
  time) and `change_round_at` (the round of change mails in progress).
- **Two host notices join the replies' family** ("Security and e-mails", "replies"; `HOST_MAIL_NOTICES=off` stops them):
  a place was freed while a waiting reply fits (at most three per event) and the first reply of a guest (to the owners
  who did not tick the daily summary). The mails that wait for a better hour are replayed by the retention sweep
  (`RETENTION_SWEEP_INTERVAL_MINUTES`) and by `npm run purge`, before the replies' erasure. **These two notices go to the owners on every box with a mail relay, with no need for
  `GUEST_MAILS`**: set `HOST_MAIL_NOTICES=off` to stop them. Nothing is written to a guest unless `GUEST_MAILS` is on.
- **A host can cancel the party** from the invitation ("Cancel the party", and "Reinstate" to undo it): two owner
  routes and a read for the dialog, a `cancelled` state of the public page, and two mails to the guests who gave an
  address. The share panel's album link can also be mailed to those guests. No setting, and no migration beyond 052.
- The `/api/about` answer gains `features.guestMail` (`true` when the box can deliver mail **and** `GUEST_MAILS` is
  `on`). The guests' day counter (`mail_daily_counts.guest_count`) is erased with the daily counts, after **seven
  days**; the per-address and per-event throttle counters (`guest_mail_throttle`) are kept **two days**, and hold no
  address, only its SHA-256 digest.

### A co-organiser role (migration 056)

- A third event role, "Co-organiser", runs the event with the owner but cannot delete it, archive it, change its
  retention, rotate the join code or make and remove co-organisers. Existing owners and moderators keep exactly what
  they had; nothing changes until an owner invites a co-organiser.
- **Nothing to set.** Co-organisers receive the host notices and digests that owners receive; moderators still do not.

### Photo book and print designs (spec 46)

- **Nothing to set.** The options and the plan of a book live in the JSON of `album_books`; 3.26 adds optional design
  choices to the options (`cover`, `opener`, `endpapers`, `guestbook`, `timeline`, `hourFooter`, `emptyCases`). The plan
  gains no field of its own for them. A book stored by an earlier version reads as it did, and no row is rewritten.
- **Five new book styles** join Classic, Magazine and Souvenir: **Black album** (`noir`), **Contact sheet**
  (`planche`), **Collection** (`collection`), **The Gazette** (`gazette`) and **Riso** (`riso`). The form opens on
  Black album for the "Midnight", "Spellbound" and "Snowflakes" ambiances and on Riso for "Guinguette" and "Love
  letter" (they opened on Magazine, Souvenir and Classic); a book already made keeps the style it has. The other styles
  are chosen by hand. A stored plan may now carry `contactSheet`, `sticker6` and `chapter` pages (and `messages` pages
  flowed in columns), and the preview DTO gains fields for them; the look gains the values `whiteFrame`, `masthead`,
  `byline`, `bandeau`, `duotone` and `flat`. The screen book of Riso uses a real Multiply blend; the printer's files
  carry no transparency.
- **The image grows** with the font files the new styles embed in the PDFs (about fifteen more TrueType files, all
  under the SIL Open Font Licence, with their licences in `src/infrastructure/media/fonts/`), and the web build with the
  faces the cards and the preview use. No font is fetched at run time.
- **Ten new card designs** (five print cards, five invitations, with a duotone photograph and a choice of stamp) need
  nothing: they appear in the print workshop's list.

### The story options of the photo book (spec 49)

- **Nothing to set.** The options of a book gain `missions` (off when absent), the draft's edits gain `hiddenMissions`, the plan may
  carry `histogram`, `histogramStart`, `missionChapters` and a `missionId` on a page, and the page templates gain `endpaper`,
  `timeline`, `postcards`, `letters`, `missionOpen` and `missionSheet`. A book stored before reads as it did; a draft stored before
  reads with no mission hidden. A book with endpapers (the `endpapers` option) now has four pages more: two at each end of the plan, so its chapters' first pages (the contents) are two higher.
- **Going back:** the stored options and plan are read by strict schemas, so a book that uses these options or pages is
  **unreadable by an older server** (it reads `corrupt`), and so is any draft this build rewrote, because its edits carry `hiddenMissions` and the older strict schema refuses the key. Do not go back to a build before this one while a book uses them; the
  supported way back is the archive taken before the upgrade ([Going back](#going-back)).

### A line inviting guests to create their own wall, and where signups come from

- Migration 055 (`signup_origin`) adds a nullable `origin` column to `signup_requests` and a small
  `signup_origin_counts` table (a day, an origin, two integers: no address, no id). The counters start at zero on
  deploy, and are kept after the 60-day erasure of the requests.
- **Every existing event reads as "on".** The shared album, the invitation page and the guest feed show a short line
  inviting guests to create their own wall, with no change to a stored row. A host turns it off with the new switch in
  the event settings ("Invite your guests to create their own wall").
- **Only on a box that takes signups.** With `SIGNUP=off` the line is never shown and the switch is hidden.
- On a box with `SITE_ADMIN=on`, the "Signups" page of the operator console shows how many requests and opened accounts
  each page brought, over the last 30 days and over all time (`GET /api/site/signups/origins`).

### Smaller things

- **The guests' feed moves by itself.** It follows the wall over a stream of its own, `GET /api/events/:slug/feed/stream`,
  with its own connection limits, separate from the wall's. While a disposable-camera evening is held back, the stream
  tells the guests nothing. **Nothing to set**; a reverse proxy that cuts idle connections falls back to a slower poll.
- **A host can start a new event from one of their own** ("Duplicate", owner only; `POST /api/events/:slug/duplicate`).
  It copies the configuration, the logo, the venue photograph, the missions, the practical information and the replies'
  form; nothing a guest sent is copied, and the invitation of the copy starts switched off.
- **A card on the event page helps send the album** to the guests the day after, once the evening is closed.

## Upgrading to 3.27

3.27.0 is a minor release: it breaks nothing the policy above promises to keep, so there is no `BREAKING` section. It
applies **five migrations**, 057 to 061, at start-up, and adds no setting. Take the steps of
[Upgrading with Docker](#upgrading-with-docker), or [without](#without-docker), with `vX.Y.Z` as `v3.27.0`; the image
is `ghcr.io/irony42/eventslide:3.27.0`.

The photo-book editor (spec 47) applies three of them (057, 058, 059); the event's menu (spec 52) adds 060, and the
operator's signup page 061.

Migration 057 (`album_book_drafts`) is a new table that holds the host's
draft of the book, and four columns added to `album_books` (`version`, `from_draft_revision`, `validated_plan_json`,
`validated_edits_json`) without rebuilding it. Every existing book reads as an automatic book of version 0, and nothing
else is rewritten. It adds no setting. Back up before upgrading, as for any release.

058 (`album_book_request_refund`) adds a `refunded` column to the
`album_book_requests` ledger of the daily ceiling and backfills it: a request whose book failed, or was voided by a
removal, is given back for good and no longer counts even after the book is redone. Nothing else changes.

059 (`album_book_mission_changed`) lets a book be marked out of date when the host rewords or deletes a mission it
shows (a new `missionChanged` reason). SQLite cannot change that list in place, so `album_books` is rebuilt: every row
is copied as it is and its two indexes are recreated. Nothing is lost, and the copy takes a moment on a box with many
books.

060 (`event_menus`) is a new table, one row per event that has a menu, erased with its event. Nothing existing is
rewritten and it adds no setting; an event has no menu until its host writes one.

061 (`signup_site_page`) adds a nullable `site_page` column to `signup_requests` and a small
`signup_site_page_counts` table (a day, a page, two integers: no address, no id), so the operator's Signups page can
list which pages of the showcase site the requests start from. Every existing request reads no page, the counters
start at zero, and nothing else is rewritten.

### Going back after a book was validated from a draft

As for any migration, the old build refuses a database that has any of 057 to 061 applied ("downgrading is not supported"), and the
way back is the archive taken before the upgrade ([Going back](#going-back)). **That is the supported path.** What
follows is for someone who has taken the guard off a 3.26 build anyway (unsupported): it reads `corrupt` a plan carrying
the new pages (`dedication`, `textPage`) or page ids, so remove the books validated from a draft first:

```sql
DELETE FROM album_books WHERE from_draft_revision IS NOT NULL;
```

then delete their PDF files from `<MEDIA_ROOT>/.books/` (`<event id>.pdf`, and the two printer files if any). The host asks for an
automatic book again afterwards.

## Upgrading to 3.28

3.28.0 is a minor release, with exceptions to the [policy above](#what-a-version-number-promises): the date is no longer
written through the invitation ([One date per event](#one-date-per-event)), and new limits on stalled or parallel
[transfers](#uploads-and-downloads-that-stop-moving) are on from the start. Check them if a client of yours uses the API.
It applies **two migrations** at start-up, 062 (`photo_auto_focal`, two empty columns on `photos`) and 063 (`one_evening_date`,
below), and adds no setting. Take the steps of [Upgrading with Docker](#upgrading-with-docker), or
[without](#without-docker), with `vX.Y.Z` as `v3.28.0`; the image is `ghcr.io/irony42/eventslide:3.28.0`. Back up
before upgrading, as for any release.

### One date per event

The event and its invitation each had their own date; there is now one, the event's. The migration:

- adds `ends_at`, `time_zone`, `start_time_known` and `date_saved_at` to `events`;
- copies onto the event the start, end and zone of an invitation that had them. **Where the two dates differed, the
  invitation's wins**: it is the one the guests were told;
- **removes the `starts_at`, `ends_at` and `time_zone` columns of `guest_invites`**, and the index on the first;
- sends no mail and erases nothing. Guest replies of an event whose invitation had no date of its own are kept for 60
  days from the upgrade at least, so that a date already past does not erase them at the first sweep. A closed event is
  the exception: its replies still go 30 days after it closed.

Anything of yours that reads those three columns (a report, a script) has to read them from `events`. An event that had
a date but none on its invitation is read in `Europe/Paris`, and its start names no hour until the host saves one.

An invitation whose start was exactly the event's, with no end, is also read as a day without an hour, because the old
invitation form filled in the event's own start by itself. If your party does start at that hour, type it again and save.

From then on the date is written with `PATCH /api/events/:slug/date`. A client of yours that sends a different date to
`PUT /api/events/:slug/guest-invite` is answered `409 guestInvite.dateBelongsToEvent` and nothing is written.
Switching an invitation on still needs a date (`400 guestInvite.needsDate`), which is now the event's. Guest replies are erased 30
days after the event closes, or 60 days after the party or the last save of its date if later, whichever comes first.

`POST /api/events` keeps the instant of `startsAt` as before. A body that also sends `startTimeKnown: false` gives a day
without an hour, stored at noon; the day and noon are those of `timeZone`, `Europe/Paris` when absent. Duplicating an
event follows the same rule, with the source's zone when the body names none. Both now refuse a year outside 2000 to 2100
(`400 guestInvite.startsAtInvalid`). A create page left open since 3.27 sends noon: reload it after the upgrade, or
correct the hour on the event's page.

### Uploads and downloads that stop moving

- An upload that brings less than 16 KiB in a minute is answered `408 upload.timedOut`.
  `UPLOAD_BODY_TIMEOUT_SECONDS` still bounds the whole upload.
- A download of an archive, an export or the replies spreadsheet, or a photo saved from the feed, whose reader takes
  nothing for five minutes has its connection closed.
- One guest holds at most 3 upload places of one kind, and never all of their event's (unless the event has only one):
  2 with the default `MAX_CONCURRENT_UPLOAD_REQUESTS_PER_EVENT`. One more is answered `429 upload.busy`, which the app retries.
- One gallery link streams at most 3 of the 4 archive places (`429 rate.limited`).

None of these figures is a setting.

### Answers that changed

- A compressed body that does not decompress, a multipart body that cannot be parsed and a photo list cursor the server
  did not issue are answered `400` (`request.invalid`, or `upload.rejected` for a multipart body), no longer `500`.
- `pageCount` of a photo book, in the book and in its preview, counts the inside pages only, without the covers: two
  fewer than before for the same book, books made before the upgrade included. In the preview, `thanks.names` is now a
  list of names, without a count beside each.
- The reaction count of a photo that is neither the guest's own nor one the wall shows is answered
  `404 photo.notFound`.
- `npm run purge` now deletes an album's archive together with the album.
- Changing or resetting a password, and "Sign out everywhere", delete the account's browser notification
  subscriptions. The web app registers again the browser used to change the password, and any other one when the event's
  replies page is opened there. Changing the password also ends its pending reset links.
- A draft event's wall now receives the join code and link, so that a rehearsal can show them. The code joins nothing
  until the event opens.

### Photographs, clips and books

- **The point each photograph is cropped around** is found at upload. For older photographs a background pass does it
  after start-up, one at a time, and waits while uploads are being processed; a PDF made again may crop differently.
- **The still picture of an HDR clip** is converted to standard colours. It needs an `ffmpeg` with the `zscale` filter,
  which the image has; without it the picture is made as before. Clips already processed keep theirs.
- **A book made again looks different**: the printed book was redrawn. A draft made before the upgrade keeps its
  chapter titles.
- **A book is written in the zone of the event's date**; the `timeZone` a request sends counts only for an event without
  a date. An event dated before the upgrade with no date on its invitation is read in `Europe/Paris`: if it was held
  elsewhere, save its date once with the right zone before making the book.

### Going back

The old build refuses a database that has 062 or 063 applied ("downgrading is not supported"), and removed columns do not come
back by themselves: **the only way back is the archive taken before the upgrade** ([Going back](#going-back)).
Restoring it loses everything done since: events, photos, replies, settings and the dates saved on the new screen.

A photo book or draft made on 3.28 may hold pages 3.27 does not know (`bleedPage`, `bleedSpread`, in the "Classic"
and "Black album" styles). A 3.27 build run over such a database answers 500 on the book page, the draft and the download
of the PDF, and a queued book of that kind stops the queue for every event. Restoring the archive avoids it. If someone
has taken the guard off instead (unsupported), deleting those rows, with the server stopped, repairs the book only. With
063 applied, a 3.27 build still fails to read or save any invitation and no longer erases expired guest replies, because
it reads the removed columns:

```sql
DELETE FROM album_books WHERE plan_json LIKE '%"bleed%' OR validated_plan_json LIKE '%"bleed%';
DELETE FROM album_book_drafts WHERE plan_json LIKE '%"bleed%';
```
