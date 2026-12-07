import json
import os
import time
from collections import Counter
import requests

SWIATY = [
    "aether", "aldous", "berufs", "brutal", "classic",
    "fobos", "gefion", "gordion", "hutena", "jaruna",
    "katahha", "lelwani", "luvia", "majuna", "nomada",
    "perkun", "tarhuna", "telawel", "tempest", "zemyna",
    "zorza"
]

PLIK_ROZKLADU = "data/rozklad_poziomow.json"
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


def sprawdz_swiat(wybrany_swiat):
    start = time.time()
    url = f"https://staticinfo.margonem.pl/online/{wybrany_swiat}.json"

    try:
        resp = requests.get(url, headers=HEADERS, timeout=10)
        resp.raise_for_status()
        online = resp.json()
    except requests.RequestException as e:
        print(f"Błąd pobierania danych dla {wybrany_swiat}: {e}")
        return

    if not online:
        print(f"\nŚwiat {wybrany_swiat.capitalize()}: brak graczy online.")
        return

    licznik = Counter()
    for g in online:
        lvl = str(g.get("l", "nieznany"))
        licznik[lvl] += 1

    posortowane = dict(
        sorted(
            licznik.items(),
            key=lambda x: (not x[0].isdigit(), -int(x[0]) if x[0].isdigit() else 0)
        )
    )

    rozklady = wczytaj_json(PLIK_ROZKLADU, {})
    rozklady[wybrany_swiat] = posortowane
    zapisz_json(PLIK_ROZKLADU, rozklady)

    czas = round(time.time() - start, 3)
    print(f"\n=== {wybrany_swiat.capitalize()} | Graczy online: {len(online)} (pobrano w {czas}s) ===")
    for lvl, ilosc in posortowane.items():
        print(f"  Poziom {lvl:>4}: {ilosc} graczy")


def menu():
    while True:
        print("\n=== SPRAWDZANIE POZIOMÓW MARGONEM ===")
        for i, swiat in enumerate(SWIATY, start=1):
            print(f"{i:2}. {swiat.capitalize():<10}", end="  ")
            if i % 3 == 0:
                print()
        print("\n 0. Wyjście")

        wybor = input("\nWybierz numer świata (lub wpisz jego nazwę): ").strip().lower()

        if wybor == "0" or wybor == "wyjscie":
            break
        elif wybor.isdigit() and 1 <= int(wybor) <= len(SWIATY):
            sprawdz_swiat(SWIATY[int(wybor) - 1])
        elif wybor in SWIATY:
            sprawdz_swiat(wybor)
        else:
            print("Nieprawidłowy wybór, spróbuj ponownie.")


if __name__ == "__main__":
    menu()