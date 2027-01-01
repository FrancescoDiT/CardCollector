# The server

What to type on the server. Everything runs with Docker Compose: PostgreSQL, the app, the daily jobs, the price files and the nightly backup. Only the port of the app is open, 3100. The hours are those of Italy, `TZ` in `compose.yaml`.

The image is for Intel and AMD processors (amd64). The first import of Magic needs about 1 GB of free memory.

## The first start

Give the commands one at a time, as root. On ZimaOS `sudo -i` makes a terminal of root, and the second line is needed again in every new terminal, because Docker cannot write in the home of root.

```bash
sudo -i
export DOCKER_CONFIG=/DATA/AppData/cardcollector/.docker
mkdir -p /DATA/AppData/cardcollector && cd /DATA/AppData/cardcollector
mkdir -p photos/small images sources && chown -R 1000:1000 photos images sources
git clone https://github.com/FrancescoDiT/CardCollector.git repo && cd repo
cp .env.example .env && chmod 600 .env
for name in DB_PASSWORD APP_DB_PASSWORD JOBS_DB_PASSWORD; do sed -i "s/^$name=.*/$name=$(openssl rand -hex 24)/" .env; done
sh ops/update.sh tag
docker compose up -d
docker compose ps
```

- Another folder than `/DATA/AppData/cardcollector` goes in `DATA_DIR`, in `.env`. The other values there have their own explanation.
- Without `git` on the server, give this before `git clone`: `git() { docker run --rm -v "$PWD:/git" alpine/git:2.56.1 "$@"; }`. `update.sh` does the same by itself. Without `openssl`, write `docker run --rm postgres:18.7 openssl` in its place.
- Give the line of the passwords only this once: the one of the database does not change in a database that is already there.
- `docker compose ps` has five services, and after half a minute `app` is `healthy`.

Then open `http://<number of the server>:3100` and **create your account at once: the first one is the administrator**. When everybody has theirs, turn off "New accounts" in Settings, Account.

The app is empty until the first import of the catalogues: the commands are in [app/README.md](../app/README.md), "The daily jobs".

The Italian codes of the newest sets of Yu-Gi-Oh! come from Yugipedia, which wants to know whom to write to. Write an address or a page of yours after `YUGIPEDIA_CONTACT=`, in `.env`: only Yugipedia receives it. Then, when the two imports of Yu-Gi-Oh! have ended:

```bash
docker compose up -d jobs                                   # a service that is already running keeps the old values
docker compose exec jobs node jobs.js run cards yugipedia   # from then on every week by itself
```

## On ZimaOS, without a terminal

[compose.zimaos.yaml](../compose.zimaos.yaml) is the same app for the interface of ZimaOS, without the clone. Choose this way or "The first start", not both: they use the same folder and the same port.

1. Copy the file and give each of the three `change-me` a password of its own, with only letters and digits. On a Mac this does it, and leaves the file ready to paste:

   ```bash
   curl -fsSL https://raw.githubusercontent.com/FrancescoDiT/CardCollector/main/compose.zimaos.yaml | perl -pe 's/change-me-\d/`openssl rand -hex 24` =~ s{\n}{}r/e' | pbcopy
   ```

2. In ZimaOS choose **+**, *Install a customized app*, *Import*, and paste it. Do it once: with other passwords the database that is already there refuses the app.
3. Open port 3100 of the server and create your account at once: the first one is the administrator.

`cardcollector-setup` ends after some seconds, and it has to: it makes the folders and the tables. The commands of this page and of "The daily jobs" change only at the start: `docker exec cardcollector-jobs` in place of `docker compose exec jobs`, and `docker exec cardcollector-backup` in place of `docker compose exec backup`.

To update, open the settings of the app in ZimaOS and save them: it takes the new images. Before a change of the database a backup goes by itself in `backups/updates`. `ops/update.sh` is not for this way.

## An update

```bash
sh ops/update.sh
```

It downloads the new image, makes a backup, takes the new files and starts everything again. If it stops with an error before `The start has failed`, the app is still the one of before. After a power cut give it again: until then the app and the jobs can stay off.

When the start has failed, the app is off, and `docker compose logs -t migrate` says why. These commands go back to the version of before. The first one prints the versions that were on this server, the newest first: the one of before is in the second line, or lower when more than one update has failed.

```bash
git reflog -5
git checkout <version of before>
sh ops/update.sh tag
docker compose up -d
```

Then `sh ops/update.sh` works again, when the correction is on GitHub.

This is enough when that log has no `Applied:` line with the hour of the update. With one, or when a version that did start has damaged the data, the data have to go back too: give the first three commands, and then in the place of the last one those of "Going back to a backup". The backup made before each update is in `backups/updates`, with the day and the hour in its name. It stays there for 30 days.

## The backups

Every night at 04:00 a dump of the database goes in `backups`: 7 days, 4 Sundays and 12 months. **It is on the same disk, and it does not have the photos.** Copy the whole folder `cardcollector` somewhere else too. `postgres`, `images` and `sources` can stay out.

```bash
docker compose exec backup bash /ops/backup.sh now      # one more, now. It replaces the one of today
docker compose exec backup bash /ops/backup.sh verify   # restores the last one in a database of its own, and compares it. Every Sunday by itself
```

### Going back to a backup

What was saved after it goes away from the app. On a new server first give the commands of "The first start" as far as `update.sh tag`. `<backup>` is a folder, such as `daily/2026-12-23` or `updates/2026-12-23-181500`. Give the commands one at a time, because `docker compose run` can take the lines pasted after it.

```bash
docker compose down
mv ../postgres ../postgres.$(date +%F-%H%M)      # if it is there
docker compose up -d --wait db
docker compose run --rm roles
docker compose run --rm --no-deps --entrypoint pg_restore backup --exit-on-error --no-owner -d cardcollector /backups/<backup>/database.dump
docker compose exec -T db psql -U cardcollector -Atc "SELECT file_name FROM portfolio.holding_photo" | while read -r f; do [ -e "../photos/$f" ] || cp -v ../photos/deleted/*/"$f" ../photos/; done
chown -R 1000:1000 ../photos ../images ../sources
docker compose up -d
```

- The line with `photos` takes back those that were deleted after the backup. The app keeps them until the end of the next day.
- An account that was deleted after the backup is open again. Who is the administrator closes it in Settings, Account.
- Everybody signs in again. Delete the old `postgres.<day>` when everything is there.

## When something is wrong

| What you see | What to do |
| --- | --- |
| `required variable APP_TAG is missing a value` | `sh ops/update.sh tag` |
| `This folder does not come from GitHub` | The command was given in another copy of the code, for example on the computer where it is written. Give it on the server, in the folder `repo` of "The first start" |
| `GitHub does not give the image`, or `denied` | The image is not ready yet, or its package on GitHub is still private: "Change visibility", in the settings of the package, makes it public |
| `app` is `Restarting` | `docker compose logs app`. With `it cannot`, the folders are missing or belong to root: the line with `chown` above, in the folder `cardcollector` |
| `service "roles" didn't complete`, and its log says `password authentication failed` | `DB_PASSWORD` is not the one of the database any more. `docker compose exec db psql -U cardcollector` and then `\password` gives it the one of `.env`. Then `docker compose up -d` |
| The app opens and refuses the sign in | Its address has a name that goes in `APP_ORIGIN`, in `.env`. Then `docker compose up -d` |
| Nothing answers and `docker compose logs db` says `No space left on device` | Free some space: the database starts again by itself |
| The bell says that the last dump could not be restored | `docker compose exec backup bash /ops/backup.sh verify` tries again and says why. With `the test needs`, the disk has too little free space for it, and the dump can be good |
| Somebody has forgotten the password | `docker compose exec app node jobs.js password` |
