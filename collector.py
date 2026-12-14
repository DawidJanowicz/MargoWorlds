import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from zoneinfo import ZoneInfo

import requests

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


# ---------------------------------------------------------------------------
# Powiadomienia Discord (opcjonalne — działają tylko, gdy ustawiono sekret)
# ---------------------------------------------------------------------------
ALERT_PROBKI_BAZOWE = 6          # ile ostatnich pomiarów tworzy średnią odniesienia
ALERT_MIN_PROBKI = 3             # minimum pomiarów, żeby w ogóle oceniać skok
ALERT_MIN_SREDNIA = 20           # ignoruj światy, na których zwykle gra < 20 osób
ALERT_MAKS_POL = 10              # maks. światów w jednym komunikacie


def _env_int(nazwa, domyslna):
    try:
        return int(os.environ.get(nazwa, "").strip() or domyslna)
    except ValueError:
        return domyslna


def _env_lista(nazwa):
    surowe = os.environ.get(nazwa, "")
    return {x.strip().lower() for x in surowe.split(",") if x.strip()}


def _czy_skok(wartosc, poprzednie, prog_proc, min_wzrost):
    """Zwraca (True, srednia) jeśli wartość jest wyraźnie wyższa od średniej z poprzednich pomiarów."""
    liczby = [v for v in poprzednie if isinstance(v, (int, float))]
    if not isinstance(wartosc, (int, float)) or len(liczby) < ALERT_MIN_PROBKI:
        return False, None
    srednia = sum(liczby) / len(liczby)
    if srednia < ALERT_MIN_SREDNIA:
        return False, srednia
    wzrost = wartosc - srednia
    return (wzrost >= min_wzrost and wartosc >= srednia * (1 + prog_proc / 100)), srednia


def wykryj_anomalie(historia, nowe_wartosci, prog_proc=50, min_wzrost=50, tylko_swiaty=None):
    """
    Porównuje nową migawkę z historią populacji.

    Zwraca słownik:
      - "skoki": lista (swiat, wartosc, srednia) dla gwałtownych wzrostów,
      - "nowe_swiaty": lista światów, których nigdy wcześniej nie było w historii.

    Alert o skoku jest wysyłany tylko na „zboczu narastającym”: jeśli poprzedni
    pomiar też był już skokiem, nie wysyłamy go drugi raz co godzinę.
    """
    wpisy = [
        w for w in historia
        if isinstance(w, dict) and not w.get("skompresowane") and isinstance(w.get("swiaty"), dict)
    ]
    wynik = {"skoki": [], "nowe_swiaty": []}
    if not wpisy:
        return wynik

    # Świat jest „nowy” tylko, jeśli nie pojawił się nigdy wcześniej w historii
    # (odporne na sytuację, gdy ostatni pomiar zapisał się tylko w jednym pliku).
    znane = set()
    for w in historia:
        if isinstance(w, dict) and isinstance(w.get("swiaty"), dict):
            znane.update(w["swiaty"].keys())
    wynik["nowe_swiaty"] = sorted(
        s for s, v in nowe_wartosci.items()
        if s not in znane and isinstance(v, int)
    )

    for swiat, wartosc in nowe_wartosci.items():
        if tylko_swiaty and swiat.lower() not in tylko_swiaty:
            continue

        seria = [w["swiaty"].get(swiat) for w in wpisy]
        bazowe = seria[-ALERT_PROBKI_BAZOWE:]
        jest_skok, srednia = _czy_skok(wartosc, bazowe, prog_proc, min_wzrost)
        if not jest_skok:
            continue

        # Zbocze narastające: czy ostatni zapisany pomiar był już skokiem?
        poprzednia_wartosc = seria[-1]
        bazowe_poprzednie = seria[-ALERT_PROBKI_BAZOWE - 1:-1]
        byl_skok, _ = _czy_skok(poprzednia_wartosc, bazowe_poprzednie, prog_proc, min_wzrost)
        if byl_skok:
            continue

        wynik["skoki"].append((swiat, int(wartosc), round(srednia, 1)))

    wynik["skoki"].sort(key=lambda x: (x[1] - x[2]), reverse=True)
    return wynik


def wyslij_powiadomienie_discord(tytul, opis, pola=None, kolor=0x38BDF8, webhook_url=None):
    """
    Wysyła komunikat Embed na Discorda. Nigdy nie przerywa zbierania danych:
    przy braku sekretu lub błędzie sieci tylko wypisuje informację w logu.
    """
    url = (webhook_url or os.environ.get("DISCORD_WEBHOOK_URL", "")).strip()
    if not url:
        return False

    embed = {
        "title": tytul[:256],
        "description": opis[:4000],
        "color": kolor,
        "footer": {"text": "MargoWorlds"},
        "timestamp": datetime.now(ZoneInfo("UTC")).isoformat(),
    }
    if pola:
        embed["fields"] = [
            {"name": str(n)[:256], "value": str(v)[:1024], "inline": True}
            for n, v in pola[:25]
        ]

    try:
        odp = requests.post(
            url,
            json={"username": "MargoWorlds", "embeds": [embed]},
            timeout=10,
        )
        if odp.status_code >= 300:
            # Nie wypisujemy adresu webhooka — to sekret.
            print(f"[Discord] Odrzucono komunikat (HTTP {odp.status_code}).")
            return False
        return True
    except requests.RequestException as e:
        print(f"[Discord] Błąd wysyłania: {type(e).__name__}")
        return False


def powiadom_o_anomaliach(anomalie, znacznik_czasu):
    if not os.environ.get("DISCORD_WEBHOOK_URL", "").strip():
        return

    if anomalie["nowe_swiaty"]:
        lista = ", ".join(s.capitalize() for s in anomalie["nowe_swiaty"])
        wyslij_powiadomienie_discord(
            "🌍 Nowy świat w pomiarach",
            f"Od pomiaru **{znacznik_czasu}** zbierane są dane z: **{lista}**.",
            kolor=0xC084FC,
        )

    skoki = anomalie["skoki"][:ALERT_MAKS_POL]
    if skoki:
        pola = [
            (
                s.capitalize(),
                f"**{v}** online\nśr. {sr} → +{round((v - sr) / sr * 100)}%",
            )
            for s, v, sr in skoki
        ]
        wyslij_powiadomienie_discord(
            "📈 Gwałtowny skok populacji",
            f"Pomiar **{znacznik_czasu}** — możliwy event, najazd lub nowa aktualizacja.",
            pola=pola,
            kolor=0xFBBF24,
        )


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

    # Analiza anomalii przed dopisaniem migawki (potrzebna jest historia sprzed pomiaru)
    try:
        nowe_wartosci = {s: wyniki_mapa.get(s, (None, None))[0] for s in wszystkie}
        historia_laczna = _polacz_historie(
            wczytaj_json(PLIK_HISTORII, []),
            wczytaj_json(PLIK_HISTORII_PRYWATNE, []),
        )
        anomalie = wykryj_anomalie(
            historia_laczna,
            nowe_wartosci,
            prog_proc=_env_int("DISCORD_ALERT_PROG_PROC", 50),
            min_wzrost=_env_int("DISCORD_ALERT_MIN_WZROST", 50),
            tylko_swiaty=_env_lista("DISCORD_ALERT_SWIATY") or None,
        )
    except Exception as e:  # analiza nigdy nie może zablokować zapisu danych
        print(f"[Discord] Pominięto analizę anomalii: {type(e).__name__}")
        anomalie = {"skoki": [], "nowe_swiaty": []}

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

    if os.environ.get("DISCORD_WEBHOOK_URL", "").strip():
        print(
            f"[Discord] Skoki: {len(anomalie['skoki'])}, nowe światy: {len(anomalie['nowe_swiaty'])}"
        )
        powiadom_o_anomaliach(anomalie, znacznik_czasu)
    else:
        print("[Discord] Powiadomienia wyłączone (brak DISCORD_WEBHOOK_URL).")


def _polacz_historie(*listy):
    """Łączy historię publiczną i prywatną po znaczniku czasu (obsługuje stary format data + godzina)."""
    mapa = {}
    for lista in listy:
        if not isinstance(lista, list):
            continue
        for w in lista:
            if not isinstance(w, dict) or not w.get("data"):
                continue
            klucz = str(w["data"]).strip()
            if w.get("godzina") and len(klucz) == 10:
                klucz = f"{klucz} {w['godzina']}"
            wpis = mapa.setdefault(
                klucz, {"data": klucz, "skompresowane": False, "swiaty": {}}
            )
            if w.get("skompresowane"):
                wpis["skompresowane"] = True
            wpis["swiaty"].update(w.get("swiaty") or {})
    return [mapa[k] for k in sorted(mapa)]


if __name__ == "__main__":
    if "--test-discord" in sys.argv:
        ok = wyslij_powiadomienie_discord(
            "✅ Test powiadomień MargoWorlds",
            "Webhook działa. Alerty o skokach populacji i nowych światach będą trafiać na ten kanał.",
            kolor=0x4ADE80,
        )
        print("Wysłano testowy komunikat." if ok else "Nie wysłano — sprawdź DISCORD_WEBHOOK_URL.")
        sys.exit(0 if ok else 1)
    zbierz_migawke(wymus="--force" in sys.argv)