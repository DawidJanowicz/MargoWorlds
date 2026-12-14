import json
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

DATA_DIR = Path(__file__).resolve().parent / "data"
RETENTION_DAYS = 30
PROFESJE = ("w", "p", "b", "h", "t", "m")
HOURLY_PROFILE_FILE = DATA_DIR / "profil_godzinowy.json"

POP_FILES = [
    "historia_populacji.json",
    "historia_populacji_prywatne.json",
]

BRACKET_FILES = [
    "historia_przedzialow.json",
    "historia_przedzialow_prywatne.json",
]


def parse_timestamp(value: str) -> datetime | None:
    for fmt in ("%Y-%m-%d %H:%M", "%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d"):
        try:
            return datetime.strptime(value[:19], fmt)
        except ValueError:
            continue
    return None


def item_timestamp_str(item: dict) -> str:
    """
    Pełny znacznik czasu wpisu. Najstarsze wpisy mają format
    {"data": "2026-12-07", "godzina": "15:37"}, nowe {"data": "2026-12-07 15:37"}.
    """
    data = str(item.get("data", "")).strip()
    godzina = str(item.get("godzina", "") or "").strip()
    if godzina and len(data) == 10:
        return f"{data} {godzina}"
    return data


def item_timestamp(item: dict) -> datetime | None:
    return parse_timestamp(item_timestamp_str(item))


def is_zero_snapshot(swiaty: dict) -> bool:
    if not isinstance(swiaty, dict) or not swiaty:
        return False
    numeric_vals = [v for v in swiaty.values() if isinstance(v, (int, float))]
    return len(numeric_vals) > 0 and sum(numeric_vals) == 0


def load_hourly_profile() -> dict:
    if HOURLY_PROFILE_FILE.exists():
        try:
            with HOURLY_PROFILE_FILE.open("r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, dict):
                    data.setdefault("dni_robocze", {})
                    data.setdefault("weekendy", {})
                    return data
        except (json.JSONDecodeError, OSError):
            pass
    return {
        "zaktualizowano": None,
        "dni_robocze": {},
        "weekendy": {},
    }


def save_hourly_profile(profile: dict) -> None:
    now_str = datetime.now(ZoneInfo("Europe/Warsaw")).strftime("%Y-%m-%d %H:%M")
    profile["zaktualizowano"] = now_str
    HOURLY_PROFILE_FILE.parent.mkdir(parents=True, exist_ok=True)
    with HOURLY_PROFILE_FILE.open("w", encoding="utf-8") as f:
        json.dump(profile, f, ensure_ascii=False, separators=(",", ":"))


def record_item_in_hourly_profile(profile: dict, item: dict, dt: datetime) -> None:
    """Dopisuje pojedynczą próbkę godzinową do trwałego profilu przed jej kompresją do średniej dobowej."""
    if item.get("skompresowane") is True:
        return
    if dt.hour == 12 and dt.minute == 0 and str(item.get("data", "")).endswith("12:00"):
        return

    bucket_key = "weekendy" if item.get("czy_weekend") else "dni_robocze"
    bucket = profile.setdefault(bucket_key, {})
    hour_str = str(dt.hour)
    swiaty = item.get("swiaty") or {}

    for world, val in swiaty.items():
        if not isinstance(val, (int, float)):
            continue
        world_hours = bucket.setdefault(world, {})
        slot = world_hours.setdefault(hour_str, {"suma": 0.0, "probki": 0})
        slot["suma"] = round(float(slot["suma"]) + float(val), 2)
        slot["probki"] = int(slot["probki"]) + 1


def purge_zero_snapshots() -> None:
    """Usuwa z wszystkich plików historii migawki, w których wszystkie światy miały 0 graczy."""
    dead_timestamps = set()

    for filename in POP_FILES:
        path = DATA_DIR / filename
        if not path.exists():
            continue
        with path.open("r", encoding="utf-8") as f:
            entries = json.load(f)
        if not isinstance(entries, list):
            continue
        for item in entries:
            if isinstance(item, dict) and is_zero_snapshot(item.get("swiaty", {})):
                ts = item_timestamp_str(item)
                if ts:
                    dead_timestamps.add(ts)

    if not dead_timestamps:
        return

    for filename in POP_FILES + BRACKET_FILES:
        path = DATA_DIR / filename
        if not path.exists():
            continue
        with path.open("r", encoding="utf-8") as f:
            entries = json.load(f)
        if not isinstance(entries, list):
            continue
        cleaned = [
            item for item in entries
            if not (isinstance(item, dict) and item_timestamp_str(item) in dead_timestamps)
        ]
        if len(cleaned) != len(entries):
            with path.open("w", encoding="utf-8") as f:
                json.dump(cleaned, f, ensure_ascii=False, indent=2)

    print(f"Usunięto zerowe migawki z przerwy technicznej: {sorted(dead_timestamps)}")


def compact_population_file(path: Path, cutoff: datetime, hourly_profile: dict) -> bool:
    if not path.exists():
        return False
    with path.open("r", encoding="utf-8") as f:
        entries = json.load(f)
    if not isinstance(entries, list) or not entries:
        return False

    recent = []
    old_by_day = defaultdict(list)

    for item in entries:
        dt = item_timestamp(item)
        if dt is None or dt >= cutoff:
            recent.append(item)
        else:
            old_by_day[dt.strftime("%Y-%m-%d")].append((dt, item))

    if not old_by_day:
        return False

    profile_updated = False
    compacted = []

    for day in sorted(old_by_day.keys()):
        day_pairs = old_by_day[day]
        for dt, item in day_pairs:
            if not item.get("skompresowane"):
                record_item_in_hourly_profile(hourly_profile, item, dt)
                profile_updated = True

        day_items = [item for _, item in day_pairs]
        if len(day_items) == 1 and day_items[0].get("skompresowane"):
            compacted.append(day_items[0])
            continue

        sums = defaultdict(float)
        counts = defaultdict(int)
        all_worlds = set()
        weekend = any(bool(x.get("czy_weekend")) for x in day_items)

        for x in day_items:
            swiaty = x.get("swiaty") or {}
            for w, val in swiaty.items():
                all_worlds.add(w)
                if isinstance(val, (int, float)):
                    sums[w] += val
                    counts[w] += 1

        merged_worlds = {}
        for w in sorted(all_worlds):
            if counts[w] > 0:
                merged_worlds[w] = round(sums[w] / counts[w], 1)
            else:
                merged_worlds[w] = None

        compacted.append({
            "data": f"{day} 12:00",
            "czy_weekend": weekend,
            "skompresowane": True,
            "swiaty": merged_worlds,
        })

    result = compacted + recent
    with path.open("w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, separators=(",", ":"))

    return profile_updated


def compact_brackets_file(path: Path, cutoff: datetime) -> None:
    if not path.exists():
        return
    with path.open("r", encoding="utf-8") as f:
        entries = json.load(f)
    if not isinstance(entries, list) or not entries:
        return

    recent = []
    old_by_day = defaultdict(list)

    for item in entries:
        dt = item_timestamp(item)
        if dt is None or dt >= cutoff:
            recent.append(item)
        else:
            old_by_day[dt.strftime("%Y-%m-%d")].append(item)

    if not old_by_day:
        return

    compacted = []
    for day in sorted(old_by_day.keys()):
        day_items = old_by_day[day]
        if len(day_items) == 1:
            compacted.append(day_items[0])
            continue

        weekend = any(bool(x.get("czy_weekend")) for x in day_items)
        world_samples = defaultdict(int)
        agg = defaultdict(lambda: defaultdict(lambda: defaultdict(float)))

        for x in day_items:
            swiaty = x.get("swiaty") or {}
            for w, brackets in swiaty.items():
                if not isinstance(brackets, dict):
                    continue
                world_samples[w] += 1
                for b_key, stats in brackets.items():
                    if not isinstance(stats, dict):
                        continue
                    agg[w][b_key]["suma"] += float(stats.get("suma") or 0)
                    for p in PROFESJE:
                        agg[w][b_key][p] += float(stats.get(p) or 0)

        merged_worlds = {}
        for w in sorted(world_samples.keys()):
            n = world_samples[w]
            merged_worlds[w] = {}
            for b_key, totals in agg[w].items():
                merged_worlds[w][b_key] = {
                    "suma": round(totals["suma"] / n, 1),
                    **{p: round(totals[p] / n, 1) for p in PROFESJE},
                }

        compacted.append({
            "data": f"{day} 12:00",
            "czy_weekend": weekend,
            "skompresowane": True,
            "swiaty": merged_worlds,
        })

    result = compacted + recent
    with path.open("w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, separators=(",", ":"))


def run() -> None:
    purge_zero_snapshots()
    now_warsaw = datetime.now(ZoneInfo("Europe/Warsaw")).replace(tzinfo=None)
    cutoff = now_warsaw - timedelta(days=RETENTION_DAYS)

    hourly_profile = load_hourly_profile()
    profile_changed = False

    for filename in POP_FILES:
        if compact_population_file(DATA_DIR / filename, cutoff, hourly_profile):
            profile_changed = True

    if profile_changed or not HOURLY_PROFILE_FILE.exists():
        save_hourly_profile(hourly_profile)

    for filename in BRACKET_FILES:
        compact_brackets_file(DATA_DIR / filename, cutoff)


if __name__ == "__main__":
    run()