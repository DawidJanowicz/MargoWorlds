import json
import os
import time
from datetime import datetime
from zoneinfo import ZoneInfo
import requests

SWIATY = [
    "aether", "aldous", "berufs", "brutal", "classic",
    "fobos", "gefion", "gordion", "hutena", "jaruna",
    "katahha", "lelwani", "luvia", "majuna", "nomada",
    "perkun", "tarhuna", "telawel", "tempest", "zemyna",
    "zorza"
]

DNI_TYGODNIA_PL = [
    "Poniedziałek", "Wtorek", "Środa", "Czwartek",
    "Piątek", "Sobota", "Niedziela"
]

PLIK_HISTORII = "data/historia_populacji.json"
HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}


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


def pobierz_liczbe_online(swiat, max_proby=3):
    url = f"https://staticinfo.margonem.pl/online/{swiat.lower()}.json"
    for proba in range(1, max_proby + 1):
        try:
            resp = requests.get(url, headers=HEADERS, timeout=15)
            if resp.status_code == 200:
                return len(resp.json())
            print(f"[{swiat}] Kod HTTP {resp.status_code} (próba {proba}/{max_proby})")
        except requests.RequestException as e:
            print(f"[{swiat}] Błąd połączenia: {e} (próba {proba}/{max_proby})")

        if proba < max_proby:
            time.sleep(2)

    return None


def zbierz_dane():
    historia = wczytaj_json(PLIK_HISTORII, [])
    
    # Czas lokalny w Polsce (automatycznie obsługuje czas letni/zimowy)
    teraz_pl = datetime.now(ZoneInfo("Europe/Warsaw"))
    data_str = teraz_pl.strftime("%Y-%m-%d")
    godzina_str = teraz_pl.strftime("%H:%M")
    nr_dnia = teraz_pl.weekday()  # 0 = Poniedziałek, 6 = Niedziela

    wpis = {
        "data": data_str,
        "godzina": godzina_str,
        "dzien_tygodnia": DNI_TYGODNIA_PL[nr_dnia],
        "czy_weekend": nr_dnia >= 5,
        "swiaty": {}
    }

    for swiat in SWIATY:
        liczba = pobierz_liczbe_online(swiat)
        wpis["swiaty"][swiat] = liczba
        status = f"{liczba} online" if liczba is not None else "BŁĄD (zapisano null)"
        print(f"[{data_str} {godzina_str}] {swiat.capitalize():<10}: {status}")
        time.sleep(0.3)

    historia.append(wpis)
    zapisz_json(PLIK_HISTORII, historia)


if __name__ == "__main__":
    zbierz_dane()