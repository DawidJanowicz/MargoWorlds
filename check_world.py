import json
import os
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from rich.console import Console
from rich.table import Table

from config import (
    PROFESJE,
    SWIATY,
    formatuj_swiat_rich,
    pobierz_surowy_online,
    wyciagnij_lvl,
)

PLIK_ROZKLADU = "data/rozklad_poziomow.json"
console = Console()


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


def pobierz_dane_swiata(swiat):
    return pobierz_surowy_online(swiat, proby=3)


def pobierz_przedzial():
    console.print("\nPodaj przedział poziomowy (wciśnij Enter, aby sprawdzić cały serwer):")
    min_str = input("  Poziom OD (np. 80): ").strip()
    max_str = input("  Poziom DO (np. 93): ").strip()

    min_lvl = int(min_str) if min_str.isdigit() else 1
    max_lvl = int(max_str) if max_str.isdigit() else 999

    if min_lvl > max_lvl:
        min_lvl, max_lvl = max_lvl, min_lvl

    return min_lvl, max_lvl


def analizuj_graczy_w_przedziale(online, min_lvl, max_lvl):
    wynik = []
    for g in online:
        lvl = wyciagnij_lvl(g)
        if lvl is not None and min_lvl <= lvl <= max_lvl:
            wynik.append(g)
    return wynik


def sprawdz_swiat(wybrany_swiat):
    min_lvl, max_lvl = pobierz_przedzial()
    start = time.time()

    with console.status(f"[bold cyan]Pobieranie danych dla {wybrany_swiat.capitalize()}...[/bold cyan]"):
        online = pobierz_dane_swiata(wybrany_swiat)

    if online is None:
        console.print(f"[red]Błąd pobierania danych dla {wybrany_swiat}.[/red]")
        return

    if not online:
        console.print(f"\nŚwiat {formatuj_swiat_rich(wybrany_swiat)}: brak graczy online.")
        return

    pelny_licznik = Counter(str(wyciagnij_lvl(g) or "nieznany") for g in online)
    posortowane_pelne = dict(
        sorted(
            pelny_licznik.items(),
            key=lambda x: (not x[0].isdigit(), -int(x[0]) if x[0].isdigit() else 0)
        )
    )
    rozklady = wczytaj_json(PLIK_ROZKLADU, {})
    rozklady[wybrany_swiat] = posortowane_pelne
    zapisz_json(PLIK_ROZKLADU, rozklady)

    pasujacy = analizuj_graczy_w_przedziale(online, min_lvl, max_lvl)
    czas = round(time.time() - start, 3)
    etykieta_przedzialu = f"{min_lvl}-{max_lvl}" if max_lvl < 999 else f"{min_lvl}+"

    console.print(
        f"\n{formatuj_swiat_rich(wybrany_swiat)} | Przedział [bold]{etykieta_przedzialu}[/bold] "
        f"[dim](pobrano w {czas}s)[/dim]"
    )
    console.print(f"Graczy w tym przedziale: [bold]{len(pasujacy)}[/bold] (na {len(online)} wszystkich online)\n")

    if not pasujacy:
        console.print("[yellow]Brak zalogowanych graczy w tym przedziale poziomowym.[/yellow]")
        return

    prof_licznik = Counter(PROFESJE.get(g.get("p"), "Nieznana") for g in pasujacy)
    tabela_prof = Table(title="Rozkład profesji w przedziale", header_style="bold white")
    tabela_prof.add_column("Profesja")
    tabela_prof.add_column("Graczy", justify="right", style="bold")
    tabela_prof.add_column("Udział", justify="right")

    for prof, ilosc in prof_licznik.most_common():
        procent = round((ilosc / len(pasujacy)) * 100, 1)
        tabela_prof.add_row(prof, str(ilosc), f"{procent}%")

    console.print(tabela_prof)

    lvl_licznik = Counter(wyciagnij_lvl(g) for g in pasujacy)
    tabela_lvl = Table(title="Poziomy w przedziale", header_style="bold white")
    tabela_lvl.add_column("Poziom", justify="right", style="bold")
    tabela_lvl.add_column("Graczy", justify="right")

    for lvl in sorted(lvl_licznik.keys(), reverse=True):
        tabela_lvl.add_row(str(lvl), str(lvl_licznik[lvl]))

    console.print(tabela_lvl)


def skanuj_przedzial_wszystkie_swiaty():
    min_lvl, max_lvl = pobierz_przedzial()
    etykieta = f"{min_lvl}-{max_lvl}" if max_lvl < 999 else f"{min_lvl}+"

    wyniki = []
    with console.status(f"[bold cyan]Skanowanie 21 światów dla przedziału {etykieta}...[/bold cyan]"):
        with ThreadPoolExecutor(max_workers=5) as executor:
            odpowiedzi = executor.map(pobierz_dane_swiata, SWIATY)
            for swiat, online in zip(SWIATY, odpowiedzi):
                if online is None:
                    continue
                pasujacy = analizuj_graczy_w_przedziale(online, min_lvl, max_lvl)
                wyniki.append((swiat, len(pasujacy), len(online)))

    wyniki.sort(key=lambda x: x[1])

    tabela = Table(
        title=f"Porównanie światów dla przedziału {etykieta} (od najluźniejszego)",
        header_style="bold white",
    )
    tabela.add_column("Świat")
    tabela.add_column("W przedziale", justify="right", style="bold")
    tabela.add_column("Wszyscy online", justify="right", style="dim")

    for swiat, w_przedziale, wszyscy in wyniki:
        tabela.add_row(formatuj_swiat_rich(swiat), str(w_przedziale), str(wszyscy))

    console.print(tabela)


def menu():
    while True:
        console.print("\n[bold cyan]=== SPRAWDZANIE POZIOMÓW I PROFESJI ===[/bold cyan]")
        for i, swiat in enumerate(SWIATY, start=1):
            console.print(f"{i:2}. {formatuj_swiat_rich(swiat):<22}", end="  ")
            if i % 3 == 0:
                console.print()
        console.print("\n[bold]99.[/bold] Porównaj ten przedział na WSZYSTKICH 21 światach")
        console.print("[bold] 0.[/bold] Powrót do menu głównego")

        wybor = input("\nWybierz numer świata (lub nazwę / 99): ").strip().lower()

        if wybor in ("0", "powrot", "wyjscie"):
            break
        elif wybor == "99":
            skanuj_przedzial_wszystkie_swiaty()
        elif wybor.isdigit() and 1 <= int(wybor) <= len(SWIATY):
            sprawdz_swiat(SWIATY[int(wybor) - 1])
        elif wybor in SWIATY:
            sprawdz_swiat(wybor)
        else:
            console.print("[red]Nieprawidłowy wybór, spróbuj ponownie.[/red]")


if __name__ == "__main__":
    menu()