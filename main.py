import os
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

from check_world import menu as menu_poziomow
from collector import (
    PLIK_HISTORII,
    SWIATY,
    pobierz_liczbe_online,
    wczytaj_json,
    zbierz_dane,
)


def pokaz_status_na_zywo():
    print("\nPobieranie aktualnej liczby graczy ze wszystkich 21 światów...")
    wyniki = {}

    # Pobieranie równoległe (całość trwa ok. 1 sekundy)
    with ThreadPoolExecutor(max_workers=10) as executor:
        odpowiedzi = executor.map(pobierz_liczbe_online, SWIATY)
        for swiat, liczba in zip(SWIATY, odpowiedzi):
            wyniki[swiat] = liczba

    # Sortowanie od najbardziej zaludnionego świata (błędy None na końcu)
    posortowane = sorted(
        wyniki.items(),
        key=lambda x: (x[1] is None, -(x[1] or 0))
    )

    suma = sum(v for v in wyniki.values() if v is not None)
    print(f"\n=== AKTUALNY STAN SERWERÓW (Łącznie online: {suma}) ===")
    for swiat, liczba in posortowane:
        if liczba is not None:
            pasek = "█" * min(liczba // 25, 30)
            print(f"  {swiat.capitalize():<10} | {liczba:>4} online  {pasek}")
        else:
            print(f"  {swiat.capitalize():<10} | BŁĄD POBIERANIA")


def pokaz_statystyki_historii():
    historia = wczytaj_json(PLIK_HISTORII, [])
    if not historia:
        print("\nBrak zebranych danych w pliku data/historia_populacji.json.")
        print("Uruchom opcję 3 lub poczekaj na pierwszy cykl GitHub Actions.")
        return

    sumy = defaultdict(int)
    liczniki = defaultdict(int)

    for wpis in historia:
        for swiat, wartosc in wpis.get("swiaty", {}).items():
            # Obsługa starego formatu (dict) oraz nowego (int)
            if isinstance(wartosc, dict):
                liczba = wartosc.get("liczba_online")
            else:
                liczba = wartosc

            if isinstance(liczba, (int, float)):
                sumy[swiat] += liczba
                liczniki[swiat] += 1

    if not liczniki:
        print("\nBrak poprawnych próbek liczbowych w historii.")
        return

    srednie = {
        swiat: round(sumy[swiat] / liczniki[swiat], 1)
        for swiat in sumy if liczniki[swiat] > 0
    }
    posortowane = sorted(srednie.items(), key=lambda x: -x[1])

    pierwszy = historia[0]
    ostatni = historia[-1]
    start_czas = f"{pierwszy.get('data', '?')} {pierwszy.get('godzina', '')}".strip()
    koniec_czas = f"{ostatni.get('data', '?')} {ostatni.get('godzina', '')}".strip()

    print(f"\n=== ANALIZA HISTORII ({len(historia)} zebranych pomiarów) ===")
    print(f"Zakres danych: od {start_czas} do {koniec_czas}\n")
    print("Średnia liczba graczy online (od najpopularniejszych):")
    for idx, (swiat, srednia) in enumerate(posortowane, start=1):
        print(f"  {idx:2}. {swiat.capitalize():<10} -> śr. {srednia:>6} graczy (próbek: {liczniki[swiat]})")


def main():
    while True:
        print("\n=========================================")
        print("       MARGOWORLDS - PANEL GŁÓWNY        ")
        print("=========================================")
        print("1. Status na żywo (wszystkie 21 światów)")
        print("2. Sprawdź rozkład poziomów na wybranym świecie")
        print("3. Zapisz ręcznie aktualną migawkę do historii")
        print("4. Pokaż podsumowanie zebranej historii (średnie)")
        print("0. Wyjście")

        wybor = input("\nWybierz opcję: ").strip()

        if wybor == "1":
            pokaz_status_na_zywo()
        elif wybor == "2":
            menu_poziomow()
        elif wybor == "3":
            print()
            zbierz_dane()
        elif wybor == "4":
            pokaz_statystyki_historii()
        elif wybor == "0":
            print("Zamykanie programu.")
            break
        else:
            print("Nieznana opcja, wybierz liczbę od 0 do 4.")


if __name__ == "__main__":
    main()