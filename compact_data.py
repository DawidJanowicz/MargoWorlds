import json
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

DATA_DIR = Path(__file__).resolve().parent / "data"
RETENTION_DAYS = 30
PROFESJE = ("w", "p", "b", "h", "t", "m")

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


def is_zero_snapshot(swiaty: dict) -> bool:
    if not isinstance(swiaty, dict) or not swiaty:
        return False
    numeric_vals = [v for v in swiaty.values() if isinstance(v, (int, float))]
    return len(numeric_vals) > 0 and sum(numeric_vals) == 0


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
                ts = item.get("data")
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
        cleaned = [item for item in entries if item.get("data") not in dead_timestamps]
        if len(cleaned) != len(entries):
            with path.open("w", encoding="utf-8") as f:
                json.dump(cleaned, f, ensure_ascii=False, indent=2)

    print(f"Usunięto zerowe migawki z przerwy technicznej: {sorted(dead_timestamps)}")


def compact_population_file(path: Path, cutoff: datetime) -> None:
    if not path.exists():
        return
    with path.open("r", encoding="utf-8") as f:
        entries = json.load(f)
    if not isinstance(entries, list) or not entries:
        return

    recent = []
    old_by_day = defaultdict(list)

    for item in entries:
        dt = parse_timestamp(str(item.get("data", "")))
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
            "swiaty": merged_worlds,
        })

    result = compacted + recent
    with path.open("w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, separators=(",", ":"))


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
        dt = parse_timestamp(str(item.get("data", "")))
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
            "swiaty": merged_worlds,
        })

    result = compacted + recent
    with path.open("w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, separators=(",", ":"))


def run() -> None:
    purge_zero_snapshots()
    now_warsaw = datetime.now(ZoneInfo("Europe/Warsaw")).replace(tzinfo=None)
    cutoff = now_warsaw - timedelta(days=RETENTION_DAYS)
    for filename in POP_FILES:
        compact_population_file(DATA_DIR / filename, cutoff)
    for filename in BRACKET_FILES:
        compact_brackets_file(DATA_DIR / filename, cutoff)


if __name__ == "__main__":
    run()