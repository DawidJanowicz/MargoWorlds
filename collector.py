import json
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from zoneinfo import ZoneInfo

from config import (
    PROFESJE,
    PRZEDZIALY_KLUCZE,
    SWIATY,
    pobierz_surowy_online,
    wyciagnij_lvl,
)

PLIK_HISTORII = "data/historia_populacji.json"
PLIK_PRZEDZIALOW = "data/historia_przedzialow.json"

DNI_TYGODNIA = [
    "poniedziałek", "wtorek", "środa", "czwartek",
    "piątek", "sobota", "niedziela"
]

KLUCZE_PROFESJI = tuple(PROFESJE.keys())


def wczytaj_json(sciezka, domyslna):
    if os.path.exists(sciezka):
        with open(sciezka, "r", encoding="utf-8") as f:
            try:
                return json.load(f)
            except json.JSONDecodeError:
                return domyslna
    return domyslna


def zapisz_json(sciezka, dane):
    os.makedirs(os.path.dirname(sciezka), exist_ok=True)
    with open(sciezka, "w", encoding="utf-8") as f:
        json.dump(dane, f, ensure_ascii=False, indent=2)


def przypisz_przedzial(lvl):
    if lvl <= 50:
        return "1-50"
    elif lvl <= 100:
        return "51-100"
    elif lvl <= 150:
        return "101-150"
    elif lvl <= 200:
        return "151-200"
    elif lvl <= 250:
        return "201-250"
    elif lvl <= 299:
        return "251-299"
    return "300+"


def pobierz_dane_swiata(swiat):
    online = pobierz_surowy_online(swiat, proby=3)
    if online is None:
        return swiat, None, None

    statystyki_przedzialow = {
        prz: {"suma": 0, **{k: 0 for k in KLUCZE_PROFESJI}}
        for prz in PRZEDZIALY_KLUCZE
    }

    for g in online:
        lvl = wyciagnij_lvl(g)
        if lvl is not None and lvl >= 1:
            prz = przypisz_przedzial(lvl)
            statystyki_przedzialow[prz]["suma"] += 1

            prof = g.get("p")
            if prof in KLUCZE_PROFESJI:
                statystyki_przedzialow[prz][prof] += 1

    return swiat, len(online), statystyki_przedzialow


def zbierz_migawke():
    teraz = datetime.now(ZoneInfo("Europe/Warsaw"))
    dzien_idx = teraz.weekday()

    wyniki_populacji = {}
    wyniki_przedzialow = {}

    with ThreadPoolExecutor(max_workers=5) as executor:
        for swiat, liczba_online, detale in executor.map(pobierz_dane_swiata, SWIATY):
            wyniki_populacji[swiat] = liczba_online
            wyniki_przedzialow[swiat] = detale

    wspolne_metadane = {
        "data": teraz.strftime("%Y-%m-%d"),
        "godzina": teraz.strftime("%H:%M"),
        "dzien_tygodnia": DNI_TYGODNIA[dzien_idx],
        "czy_weekend": dzien_idx >= 5,
    }

    # Ogolny
    wpis_populacji = {**wspolne_metadane, "swiaty": wyniki_populacji}
    historia_pop = wczytaj_json(PLIK_HISTORII, [])
    historia_pop.append(wpis_populacji)
    zapisz_json(PLIK_HISTORII, historia_pop)

    # Z przedzialami i prof
    wpis_przedzialow = {**wspolne_metadane, "swiaty": wyniki_przedzialow}
    historia_prz = wczytaj_json(PLIK_PRZEDZIALOW, [])
    historia_prz.append(wpis_przedzialow)
    zapisz_json(PLIK_PRZEDZIALOW, historia_prz)

    print(
        f"[{wpis_populacji['data']} {wpis_populacji['godzina']}] "
        f"Zapisano populację oraz rozkład przedziałów/profesji dla {len(SWIATY)} światów."
    )


if __name__ == "__main__":
    zbierz_migawke()