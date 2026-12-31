"""Save the daily Cardmarket price files, one compressed CSV per game and day.

Usage: prices.py now | schedule | status
Files: <root>/2026-12-23/magic.csv.gz, yugioh.csv.gz, pokemon.csv.gz
"""
import csv, datetime as dt, gzip, json, os, pathlib, sys, time, urllib.request

ROOT = pathlib.Path(os.environ.get("PRICE_ROOT", "/prices"))
BASE = os.environ.get("PRICE_BASE_URL", "https://downloads.s3.cardmarket.com/productCatalog/priceGuide")
FETCH_TIME = dt.time.fromisoformat(os.environ.get("FETCH_TIME", "06:00"))
RETRY_SECONDS = int(os.environ.get("RETRY_SECONDS", "3600"))
GAMES = {"magic": 1, "yugioh": 3, "pokemon": 6}


def fetch(game: str) -> dt.date:
    """Download one file, save it under the day written inside it and return that day."""
    request = urllib.request.Request(f"{BASE}/price_guide_{GAMES[game]}.json", headers={"User-Agent": "cardcollector/0.1"})
    with urllib.request.urlopen(request, timeout=120) as response:
        data = json.load(response)
    day = dt.datetime.fromisoformat(data["createdAt"]).date()
    rows = data["priceGuides"]
    if not rows or not all(isinstance(row.get("idProduct"), int) for row in rows):
        raise ValueError("unexpected content")

    target = ROOT / day.isoformat() / f"{game}.csv.gz"
    if not target.exists():
        columns = list(dict.fromkeys(key for row in rows for key in row))
        target.parent.mkdir(parents=True, exist_ok=True)
        partial = target.with_suffix(".partial")
        with gzip.open(partial, "wt", newline="", encoding="utf-8") as output:
            writer = csv.DictWriter(output, columns)
            writer.writeheader()
            writer.writerows(rows)
        partial.replace(target)
        print(f"{game}: saved {len(rows)} prices of {day}", flush=True)
    return day


def missing(day: dt.date) -> list[str]:
    return [game for game in GAMES if not (ROOT / day.isoformat() / f"{game}.csv.gz").exists()]


def run(games: list[str]) -> bool:
    ok = True
    for game in games:
        try:
            fetch(game)
        except Exception as error:  # one broken file must not stop the other games
            ok = False
            print(f"{game}: {type(error).__name__}: {error}", file=sys.stderr, flush=True)
    return ok


def schedule() -> None:
    while True:
        now = dt.datetime.now()
        todo = missing(now.date())
        if todo and now.time() >= FETCH_TIME:
            run(todo)
            if missing(now.date()):  # failed, or today's file is not published yet
                time.sleep(RETRY_SECONDS)
                continue
        next_run = dt.datetime.combine(now.date(), FETCH_TIME)
        if next_run <= dt.datetime.now():
            next_run += dt.timedelta(days=1)
        time.sleep(max(1, (next_run - dt.datetime.now()).total_seconds()))


def status() -> bool:
    today = dt.date.today()
    return any(not missing(today - dt.timedelta(days=age)) for age in range(3))


if __name__ == "__main__":
    match sys.argv[1:]:
        case ["now"]:
            sys.exit(0 if run(list(GAMES)) else 1)
        case ["schedule"]:
            schedule()
        case ["status"]:
            sys.exit(0 if status() else 1)
        case _:
            sys.exit(__doc__)
