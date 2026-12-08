import json
import os
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from rich.console import Console
from rich.table import Table

from config import (
    PROFESJE,
    formatuj_swiat_rich,
    pobierz_surowy_online,
    wybierz_zakres_swiatow,
    wyciagnij_lvl,
)

console = Console()
PLIK_MOBY = "data/moby.json"

KATEGORIE_MOBOW = [
    ("elita_ii", "Elity II", "yellow"),
    ("herosi", "Herosi", "cyan"),
    ("kolosi", "Kolosi", "magenta"),
    ("tytani", "Tytani", "red"),
]


def wczytaj_moby():
    if not os.path.exists(PLIK_MOBY):
        return {}
    try:
        with open(PLIK_MOBY, "r", encoding="utf-8") as f:
            dane = json.load(f)
        return dane if isinstance(dane, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def wyswietl_moby_w_przedziale(min_lvl, max_lvl):
    dane = wczytaj_moby()
    if not dane:
        return

    znalezione_linie = []
    for klucz, etykieta, kolor in KATEGORIE_MOBOW:
        lista = dane.get(klucz, [])
        pasujace = [
            f"[{kolor}]{m['nazwa']}[/{kolor}] [dim]({m['poziom']} lvl)[/dim]"
            for m in lista
            if isinstance(m, dict)
            and isinstance(m.get("poziom"), int)
            and min_lvl <= m["poziom"] <= max_lvl
        ]
        if pasujace:
            znalezione_linie.append(f"[bold {kolor}]{etykieta}:[/bold {kolor}] {', '.join(pasujace)}")

    if znalezione_linie:
        console.print()
        for linia in znalezione_linie:
            console.print(linia)


def wyswietl_liste_graczy(pasujacy, wybrany_swiat, etykieta_przedzialu):
    decyzja = input("\nWyświetlić nazwy graczy z tego przedziału? (t/n, Enter = n): ").strip().lower()

    if decyzja not in ("t", "tak", "y", "yes"):
        return

    do_wyswietlenia = sorted(
        pasujacy,
        key=lambda g: (-(wyciagnij_lvl(g) or 0), str(g.get("n", "")).lower()),
    )

    tabela = Table(
        title=f"Gracze online: {wybrany_swiat.capitalize()} ({etykieta_przedzialu}) — {len(do_wyswietlenia)}",
        header_style="bold white",
    )
    tabela.add_column("Lp.", justify="right", style="dim")
    tabela.add_column("Nick", style="bold")
    tabela.add_column("Poziom", justify="right", style="cyan")
    tabela.add_column("Profesja")

    for idx, gracz in enumerate(do_wyswietlenia, start=1):
        nick = str(gracz.get("n", "-"))
        lvl = wyciagnij_lvl(gracz)
        lvl_str = str(lvl) if lvl is not None else "-"
        kod_prof = gracz.get("p", "")
        nazwa_prof = PROFESJE.get(kod_prof, kod_prof or "-")
        tabela.add_row(str(idx), nick, lvl_str, nazwa_prof)

    console.print(tabela)


def pobierz_dane_swiata(swiat):
    return pobierz_surowy_online(swiat)


def analizuj_graczy_w_przedziale(online, min_lvl, max_lvl):
    pasujacy = []
    for g in online:
        lvl = wyciagnij_lvl(g)
        if lvl is not None and min_lvl <= lvl <= max_lvl:
            pasujacy.append(g)
    return pasujacy


def pobierz_przedzial():
    min_str = input("Minimalny poziom (Enter = 1): ").strip()
    max_str = input("Maksymalny poziom (Enter = 999): ").strip()
    min_lvl = int(min_str) if min_str.isdigit() else 1
    max_lvl = int(max_str) if max_str.isdigit() else 999
    if min_lvl > max_lvl:
        min_lvl, max_lvl = max_lvl, min_lvl
    return min_lvl, max_lvl


def sprawdz_swiat(wybrany_swiat):
    min_lvl, max_lvl = pobierz_przedzial()

    with console.status(f"[bold cyan]Pobieranie danych dla {wybrany_swiat.capitalize()}...[/bold cyan]"):
        online = pobierz_dane_swiata(wybrany_swiat)

    if online is None:
        console.print(f"[red]Błąd pobierania danych dla {wybrany_swiat}.[/red]")
        return

    pasujacy = analizuj_graczy_w_przedziale(online, min_lvl, max_lvl)
    etykieta = f"{min_lvl}-{max_lvl}" if max_lvl < 999 else f"{min_lvl}+"
    procent_serwera = round((len(pasujacy) / len(online)) * 100, 1) if online else 0.0

    console.print(
        f"\nŚwiat: {formatuj_swiat_rich(wybrany_swiat)} | "
        f"Przedział: [bold]{etykieta}[/bold] | "
        f"Graczy w przedziale: [bold]{len(pasujacy)}[/bold] / {len(online)} ({procent_serwera}%)"
    )

    if not pasujacy:
        console.print("[yellow]Brak graczy w tym przedziale poziomowym.[/yellow]")
        wyswietl_moby_w_przedziale(min_lvl, max_lvl)
        return

    licznik_prof = Counter(g.get("p", "") for g in pasujacy)

    tabela = Table(header_style="bold white")
    tabela.add_column("Profesja")
    tabela.add_column("Liczba", justify="right", style="bold")
    tabela.add_column("Udział", justify="right")

    for kod, nazwa in PROFESJE.items():
        ilosc = licznik_prof.get(kod, 0)
        udzial = round((ilosc / len(pasujacy)) * 100, 1)
        tabela.add_row(nazwa, str(ilosc), f"{udzial}%")

    console.print(tabela)
    wyswietl_moby_w_przedziale(min_lvl, max_lvl)
    wyswietl_liste_graczy(pasujacy, wybrany_swiat, etykieta)


def porownaj_wszystkie_swiaty(lista_swiatow, etykieta_zakresu):
    min_lvl, max_lvl = pobierz_przedzial()
    etykieta = f"{min_lvl}-{max_lvl}" if max_lvl < 999 else f"{min_lvl}+"

    dane_mapa = {}
    with console.status(
        f"[bold cyan]Skanowanie przedziału {etykieta} ({etykieta_zakresu}: {len(lista_swiatow)} światów)...[/bold cyan]"
    ):
        with ThreadPoolExecutor(max_workers=3) as executor:
            for swiat, online in zip(lista_swiatow, executor.map(pobierz_dane_swiata, lista_swiatow)):
                dane_mapa[swiat] = online

        nieudane = [s for s, online in dane_mapa.items() if online is None]
        if nieudane:
            time.sleep(1.5)
            for swiat in nieudane:
                dane_mapa[swiat] = pobierz_dane_swiata(swiat)

    wyniki = []
    for swiat in lista_swiatow:
        online = dane_mapa.get(swiat)
        if online is None:
            wyniki.append((swiat, None, 0, "-"))
            continue
        pasujacy = analizuj_graczy_w_przedziale(online, min_lvl, max_lvl)
        if pasujacy:
            licznik_prof = Counter(g.get("p", "") for g in pasujacy)
            top_kod = max(PROFESJE.keys(), key=lambda k: licznik_prof.get(k, 0))
            top_ilosc = licznik_prof.get(top_kod, 0)
            top_opis = f"{PROFESJE[top_kod]} ({top_ilosc})" if top_ilosc > 0 else "-"
        else:
            top_opis = "-"
        wyniki.append((swiat, len(pasujacy), len(online), top_opis))

    wyniki.sort(key=lambda x: (x[1] is None, -(x[1] or 0)))

    tabela = Table(
        title=f"Gracze w przedziale {etykieta} — {etykieta_zakresu}",
        header_style="bold white",
    )
    tabela.add_column("Świat")
    tabela.add_column("W przedziale", justify="right", style="bold")
    tabela.add_column("Online łącznie", justify="right", style="dim")
    tabela.add_column("Dominująca profesja")

    for swiat, w_prz, wszyscy, top_opis in wyniki:
        if w_prz is None:
            tabela.add_row(formatuj_swiat_rich(swiat), "[red]Błąd[/red]", "-", "-")
        else:
            tabela.add_row(formatuj_swiat_rich(swiat), str(w_prz), str(wszyscy), top_opis)

    console.print(tabela)
    wyswietl_moby_w_przedziale(min_lvl, max_lvl)


def menu():
    lista_swiatow, etykieta_zakresu = wybierz_zakres_swiatow(console)
    if not lista_swiatow:
        console.print("[yellow]Brak światów do wyświetlenia w wybranym zakresie.[/yellow]")
        return

    while True:
        console.print(f"\n[bold cyan]=== SPRAWDŹ PRZEDZIAŁ POZIOMOWY ({etykieta_zakresu.upper()}) ===[/bold cyan]")
        for i, swiat in enumerate(lista_swiatow, start=1):
            console.print(f"{i:2}. {formatuj_swiat_rich(swiat):<22}", end="  ")
            if i % 3 == 0:
                console.print()
        console.print(f"\n[bold]99.[/bold] Porównaj WSZYSTKIE światy z zakresu ({len(lista_swiatow)})")
        console.print("[bold]88.[/bold] Zmień zakres (Wszystkie / Publiczne / Prywatne)")
        console.print("[bold] 0.[/bold] Powrót do menu głównego")

        wybor = input("\nWybierz numer świata (lub nazwę / 99 / 88): ").strip().lower()

        if wybor in ("0", "powrot", "wyjscie"):
            break
        elif wybor == "88":
            lista_swiatow, etykieta_zakresu = wybierz_zakres_swiatow(console)
        elif wybor == "99":
            porownaj_wszystkie_swiaty(lista_swiatow, etykieta_zakresu)
        elif wybor.isdigit() and 1 <= int(wybor) <= len(lista_swiatow):
            sprawdz_swiat(lista_swiatow[int(wybor) - 1])
        elif wybor in lista_swiatow:
            sprawdz_swiat(wybor)
        else:
            console.print("[red]Nieprawidłowy wybór, spróbuj ponownie.[/red]")


if __name__ == "__main__":
    menu()