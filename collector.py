import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from zoneinfo import ZoneInfo

from config import (
    BAZOWE_SWIATY_INFO,
    PROFESJE,
    PRZEDZIALY_KLUCZE,
    pobierz_surowy_online,
    wczytaj_prywatne_swiaty,
    wyciagnij_lvl,
)

PLIK_HISTORII = "data/historia_populacji.json"
PLIK_PRZEDZIALOW = "data/historia_przedzialow.json"
PLIK_HISTORII_PRYWATNE = "data/historia_populacji_prywatne.json"
PLIK_PRZEDZIALOW_PRYWATNE = "data/historia_przedzialow_prywatne.json"


def wczytaj_json(sciezka, domyslna):
    if not os.path.exists(sciezka):
        return domyslna
    try:
        with open(sciezka, "r", encoding="utf-8") as f:
            return json.load(f)
    except (json.JSONDecodeError, OSError):
        return domyslna


def zapisz_json(sciezka, dane):
    os.makedirs(os.path.dirname(sciezka), exist_ok=True)
    with open(sciezka, "w", encoding="utf-8") as f:
        json.dump(dane, f, ensure_ascii=False, indent=2)


def czy_przerwa_techniczna(teraz):
    """Zwraca True w codziennym oknie przerwy technicznej Margonem (03:35-05:15 czasu polskiego)."""
    minuty_dnia = teraz.hour * 60 + teraz.minute
    return (3 * 60 + 35) <= minuty_dnia <= (5 * 60 + 15)


def przypisz_przedzial(lvl):
    if lvl <= 50:
        return "1-50"
    if lvl <= 100:
        return "51-100"
    if lvl <= 150:
        return "101-150"
    if lvl <= 200:
        return "151-200"
    if lvl <= 250:
        return "201-250"
    if lvl <= 299:
        return "251-299"
    return "300+"


def agreguj_przedzialy(online):
    wynik = {
        prz: {"suma": 0, **{k: 0 for k in PROFESJE}}
        for prz in PRZEDZIALY_KLUCZE
    }
    for g in online:
        lvl = wyciagnij_lvl(g)
        if lvl is None:
            continue
        prz = przypisz_przedzial(lvl)
        wynik[prz]["suma"] += 1
        prof = g.get("p", "")
        if prof in PROFESJE:
            wynik[prz][prof] += 1
    return wynik


def pobierz_dane_swiata(swiat):
    online = pobierz_surowy_online(swiat)
    if online is None or not isinstance(online, list):
        return swiat, None, None
    return swiat, len(online), agreguj_przedzialy(online)


def _zapisz_grupe_do_historii(lista_swiatow, wyniki_mapa, znacznik_czasu, czy_weekend, plik_pop, plik_prz):
    if not lista_swiatow:
        return

    wpis_populacji = {
        "data": znacznik_czasu,
        "czy_weekend": czy_weekend,
        "swiaty": {},
    }
    wpis_przedzialow = {
        "data": znacznik_czasu,
        "czy_weekend": czy_weekend,
        "swiaty": {},
    }

    for swiat in lista_swiatow:
        liczba, przedzialy = wyniki_mapa.get(swiat, (None, None))
        wpis_populacji["swiaty"][swiat] = liczba
        wpis_przedzialow["swiaty"][swiat] = przedzialy

    historia_pop = wczytaj_json(plik_pop, [])
    historia_pop.append(wpis_populacji)
    zapisz_json(plik_pop, historia_pop)

    historia_prz = wczytaj_json(plik_prz, [])
    historia_prz.append(wpis_przedzialow)
    zapisz_json(plik_prz, historia_prz)


def zbierz_migawke(wymus=False):
    teraz = datetime.now(ZoneInfo("Europe/Warsaw"))
    znacznik_czasu = teraz.strftime("%Y-%m-%d %H:%M")

    if not wymus and czy_przerwa_techniczna(teraz):
        print(f"[{znacznik_czasu}] Pominięto pomiar — okno przerwy technicznej (03:35-05:15).")
        return

    czy_weekend = teraz.weekday() >= 5

    publiczne = list(BAZOWE_SWIATY_INFO.keys())
    prywatne = wczytaj_prywatne_swiaty()
    wszystkie = publiczne + prywatne

    wyniki_mapa = {}
    with ThreadPoolExecutor(max_workers=3) as executor:
        for swiat, liczba, przedzialy in executor.map(pobierz_dane_swiata, wszystkie):
            wyniki_mapa[swiat] = (liczba, przedzialy)

    nieudane = [s for s, (liczba, _) in wyniki_mapa.items() if liczba is None]
    if nieudane:
        time.sleep(1.5)
        for swiat in nieudane:
            _, liczba, przedzialy = pobierz_dane_swiata(swiat)
            wyniki_mapa[swiat] = (liczba, przedzialy)

    suma_publicznych = sum(
        wyniki_mapa[s][0]
        for s in publiczne
        if isinstance(wyniki_mapa.get(s, (None,))[0], int)
    )
    suma_wszystkich = sum(
        wyniki_mapa[s][0]
        for s in wszystkie
        if isinstance(wyniki_mapa.get(s, (None,))[0], int)
    )

    if suma_publicznych == 0 or suma_wszystkich == 0:
        print(
            f"[{znacznik_czasu}] Pominięto zapis — wykryto 0 graczy online "
            f"(trwa przerwa techniczna lub restart serwerów)."
        )
        return

    _zapisz_grupe_do_historii(
        publiczne,
        wyniki_mapa,
        znacznik_czasu,
        czy_weekend,
        PLIK_HISTORII,
        PLIK_PRZEDZIALOW,
    )
    _zapisz_grupe_do_historii(
        prywatne,
        wyniki_mapa,
        znacznik_czasu,
        czy_weekend,
        PLIK_HISTORII_PRYWATNE,
        PLIK_PRZEDZIALOW_PRYWATNE,
    )

    ok_pub = sum(1 for s in publiczne if wyniki_mapa.get(s, (None,))[0] is not None)
    ok_priv = sum(1 for s in prywatne if wyniki_mapa.get(s, (None,))[0] is not None)
    print(
        f"[{znacznik_czasu}] Zapisano migawkę — publiczne: {ok_pub}/{len(publiczne)}, "
        f"prywatne: {ok_priv}/{len(prywatne)}"
    )


if __name__ == "__main__":
    zbierz_migawke(wymus="--force" in sys.argv)