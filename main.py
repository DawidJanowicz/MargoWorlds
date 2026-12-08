import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from rich.console import Console
from rich.panel import Panel
from rich.prompt import Prompt
from rich.table import Table

from check_world import menu as menu_przedzialow
from collector import (
    PLIK_HISTORII,
    PLIK_HISTORII_PRYWATNE,
    PLIK_PRZEDZIALOW,
    PLIK_PRZEDZIALOW_PRYWATNE,
    pobierz_dane_swiata,
    wczytaj_json,
    zbierz_migawke,
)
from config import (
    BAZOWE_SWIATY_INFO,
    ETYKIETY_TYPOW,
    KANDYDACI_PRYWATNE,
    PROFESJE,
    PRZEDZIALY_KLUCZE,
    SWIATY_INFO,
    formatuj_swiat_rich,
    odswiez_liste_swiatow,
    skanuj_i_zapisz_prywatne_swiaty,
    testuj_api_swiata,
    wczytaj_prywatne_swiaty,
    wybierz_zakres_swiatow,
    zapisz_prywatne_swiaty,
)
from update_moby import aktualizuj_moby

console = Console()


def pokaz_status_na_zywo():
    lista_swiatow, etykieta_zakresu = wybierz_zakres_swiatow(console)
    if not lista_swiatow:
        console.print("[yellow]Brak światów do sprawdzenia w wybranym zakresie.[/yellow]")
        return

    start = time.time()
    wyniki_mapa = {}

    with console.status(f"[bold cyan]Pobieranie statusu ({etykieta_zakresu}: {len(lista_swiatow)} światów)...[/bold cyan]"):
        with ThreadPoolExecutor(max_workers=3) as executor:
            for swiat, online, _ in executor.map(pobierz_dane_swiata, lista_swiatow):
                wyniki_mapa[swiat] = online

        nieudane = [s for s, online in wyniki_mapa.items() if online is None]
        if nieudane:
            time.sleep(1.5)
            for swiat in nieudane:
                _, online, _ = pobierz_dane_swiata(swiat)
                wyniki_mapa[swiat] = online

    czas = round(time.time() - start, 2)
    wyniki = list(wyniki_mapa.items())
    wyniki.sort(key=lambda x: (x[1] is None, -(x[1] or 0)))

    tabela = Table(
        title=f"Status światów Margonem — {etykieta_zakresu} ({czas}s)",
        header_style="bold white",
    )
    tabela.add_column("#", justify="right", style="dim")
    tabela.add_column("Świat")
    tabela.add_column("Typ")
    tabela.add_column("Graczy online", justify="right", style="bold")

    suma_online = 0
    for idx, (swiat, online) in enumerate(wyniki, start=1):
        typ_kod = SWIATY_INFO.get(swiat, {}).get("typ", "prywatny")
        typ_opis = ETYKIETY_TYPOW.get(typ_kod, typ_kod)
        if online is not None:
            suma_online += online
            stan_str = str(online)
        else:
            stan_str = "[red]Błąd[/red]"
        tabela.add_row(str(idx), formatuj_swiat_rich(swiat), typ_opis, stan_str)

    console.print(tabela)
    console.print(
        f"Łącznie online: [bold]{suma_online}[/bold] graczy | "
        f"Legenda: [bold red]PvP[/bold red] · [gold1]Zwykły[/gold1] · "
        f"[bold green]Bez PvP[/bold green] · [bold cyan]Prywatny[/bold cyan]\n"
    )


def pokaz_historie_populacji():
    lista_swiatow, etykieta_zakresu = wybierz_zakres_swiatow(console)
    dozwolone = set(lista_swiatow)

    wpisy = []
    if etykieta_zakresu in ("Wszystkie", "Publiczne"):
        wpisy.extend(wczytaj_json(PLIK_HISTORII, []))
    if etykieta_zakresu in ("Wszystkie", "Prywatne"):
        wpisy.extend(wczytaj_json(PLIK_HISTORII_PRYWATNE, []))

    if not wpisy:
        console.print(f"[yellow]Brak zapisanych danych historycznych dla zakresu: {etykieta_zakresu}.[/yellow]")
        return

    sumy = defaultdict(int)
    liczniki = defaultdict(int)
    daty = []

    for wpis in wpisy:
        if "data" in wpis:
            daty.append(wpis["data"])
        for swiat, liczba in wpis.get("swiaty", {}).items():
            if swiat in dozwolone and isinstance(liczba, int):
                sumy[swiat] += liczba
                liczniki[swiat] += 1

    srednie = [
        (swiat, round(sumy[swiat] / liczniki[swiat], 1), liczniki[swiat])
        for swiat in sumy
        if liczniki[swiat] > 0
    ]
    srednie.sort(key=lambda x: x[1], reverse=True)

    if not srednie:
        console.print(f"[yellow]Brak poprawnych próbek dla zakresu: {etykieta_zakresu}.[/yellow]")
        return

    daty.sort()
    zakres_dat = f"{daty[0]} -> {daty[-1]}" if daty else "-"
    tabela = Table(
        title=f"Średnia populacja — {etykieta_zakresu} ({zakres_dat})",
        header_style="bold white",
    )
    tabela.add_column("#", justify="right", style="dim")
    tabela.add_column("Świat")
    tabela.add_column("Typ")
    tabela.add_column("Śr. online", justify="right", style="bold")
    tabela.add_column("Liczba próbek", justify="right", style="dim")

    for idx, (swiat, sr, probki) in enumerate(srednie, start=1):
        typ_kod = SWIATY_INFO.get(swiat, {}).get("typ", "prywatny")
        typ_opis = ETYKIETY_TYPOW.get(typ_kod, typ_kod)
        tabela.add_row(str(idx), formatuj_swiat_rich(swiat), typ_opis, str(sr), str(probki))

    console.print(tabela)


def pokaz_historie_przedzialow():
    lista_swiatow, etykieta_zakresu = wybierz_zakres_swiatow(console)
    if not lista_swiatow:
        console.print("[yellow]Brak światów w wybranym zakresie.[/yellow]")
        return

    console.print(f"\n[bold cyan]=== DOSTĘPNE ŚWIATY ({etykieta_zakresu.upper()}) ===[/bold cyan]")
    for i, swiat in enumerate(lista_swiatow, start=1):
        console.print(f"{i:2}. {formatuj_swiat_rich(swiat):<22}", end="  ")
        if i % 3 == 0:
            console.print()
    console.print()

    domyslny = "classic" if "classic" in lista_swiatow else lista_swiatow[0]
    wybor_raw = Prompt.ask(
        "\nPodaj numer lub nazwę świata do analizy historycznej przedziałów",
        default=domyslny,
    ).strip().lower()

    if wybor_raw.isdigit() and 1 <= int(wybor_raw) <= len(lista_swiatow):
        wybor = lista_swiatow[int(wybor_raw) - 1]
    else:
        wybor = wybor_raw

    if wybor not in lista_swiatow:
        console.print(f"[red]Nieznany świat w wybranym zakresie: {wybor}[/red]")
        return

    sciezka_pliku = (
        PLIK_PRZEDZIALOW if wybor in BAZOWE_SWIATY_INFO else PLIK_PRZEDZIALOW_PRYWATNE
    )
    historia = wczytaj_json(sciezka_pliku, [])
    if not historia:
        console.print(
            f"[yellow]Brak danych historycznych w {sciezka_pliku}. Uruchom opcję 5, aby zapisać pierwszą migawkę.[/yellow]"
        )
        return

    sumy_prz = {p: 0 for p in PRZEDZIALY_KLUCZE}
    sumy_prof = {p: {k: 0 for k in PROFESJE} for p in PRZEDZIALY_KLUCZE}
    probki = 0

    for wpis in historia:
        dane_swiata = wpis.get("swiaty", {}).get(wybor)
        if not isinstance(dane_swiata, dict):
            continue
        probki += 1
        for prz in PRZEDZIALY_KLUCZE:
            blok = dane_swiata.get(prz, {})
            sumy_prz[prz] += blok.get("suma", 0)
            for k in PROFESJE:
                sumy_prof[prz][k] += blok.get(k, 0)

    if probki == 0:
        console.print(f"[yellow]Brak poprawnych próbek dla świata {wybor.capitalize()}.[/yellow]")
        return

    tabela = Table(
        title=f"Historia przedziałów i profesji: {wybor.capitalize()} (średnia z {probki} pomiarów)"
    )
    tabela.add_column("Przedział", style="bold")
    tabela.add_column("Śr. graczy", justify="right")
    tabela.add_column("Dominująca profesja w przedziale")

    for prz in PRZEDZIALY_KLUCZE:
        sr_graczy = round(sumy_prz[prz] / probki, 1)
        if sumy_prz[prz] > 0:
            top_kod = max(PROFESJE.keys(), key=lambda k: sumy_prof[prz][k])
            udzial = round((sumy_prof[prz][top_kod] / sumy_prz[prz]) * 100, 1)
            top_opis = f"{PROFESJE[top_kod]} ({udzial}%)"
        else:
            top_opis = "-"
        tabela.add_row(prz, str(sr_graczy), top_opis)

    console.print(tabela)


def menu_swiaty_prywatne():
    while True:
        prywatne = wczytaj_prywatne_swiaty()
        console.print("\n[bold cyan]=== ŚWIATY PRYWATNE ===[/bold cyan]")
        if prywatne:
            for idx, nazwa in enumerate(prywatne, start=1):
                console.print(f"  {idx:2}. [bold cyan]{nazwa.capitalize()}[/bold cyan]")
        else:
            console.print("  [dim]Brak zapisanych światów prywatnych.[/dim]")

        console.print("\n[bold green]1.[/bold green] Dodaj świat prywatny (z testem dostępności API)")
        console.print("[bold yellow]2.[/bold yellow] Usuń świat prywatny (z lokalnej listy)")
        console.print("[bold cyan]3.[/bold cyan] Przetestuj połączenie API dla zapisanych światów")
        console.print(f"[bold magenta]4.[/bold magenta] Przeskanuj i zaimportuj dostępne światy ({len(KANDYDACI_PRYWATNE)} kandydatów)")
        console.print("[bold red]0.[/bold red] Powrót do menu głównego")

        wybor = Prompt.ask("Wybierz akcję", choices=["0", "1", "2", "3", "4"], default="1")

        if wybor == "0":
            break
        elif wybor == "1":
            nazwa = Prompt.ask("Podaj nazwę świata prywatnego (np. unia, mordor, syberia)").strip().lower()
            if not nazwa:
                continue
            if nazwa in BAZOWE_SWIATY_INFO:
                console.print(f"[yellow]Świat {nazwa.capitalize()} znajduje się już na głównej liście światów.[/yellow]")
                continue
            if nazwa in prywatne:
                console.print(f"[yellow]Świat {nazwa.capitalize()} jest już na liście prywatnej.[/yellow]")
                continue

            with console.status(f"[bold cyan]Testowanie publicznego API dla {nazwa.capitalize()}...[/bold cyan]"):
                ok, komunikat = testuj_api_swiata(nazwa)

            if ok:
                prywatne.append(nazwa)
                zapisz_prywatne_swiaty(prywatne)
                odswiez_liste_swiatow()
                console.print(f"[bold green]Dodano świat {nazwa.capitalize()}![/bold green] ({komunikat})")
            else:
                console.print(f"[bold red]Nie można dodać świata {nazwa.capitalize()}:[/bold red] {komunikat}")
                wymus = Prompt.ask("Zapisać mimo błędu API?", choices=["t", "n"], default="n")
                if wymus == "t":
                    prywatne.append(nazwa)
                    zapisz_prywatne_swiaty(prywatne)
                    odswiez_liste_swiatow()
                    console.print(f"[yellow]Zapisano {nazwa.capitalize()} warunkowo.[/yellow]")

        elif wybor == "2":
            if not prywatne:
                console.print("[yellow]Lista światów prywatnych jest pusta.[/yellow]")
                continue
            cel = Prompt.ask("Podaj numer lub nazwę świata do usunięcia").strip().lower()
            do_usuniecia = None
            if cel.isdigit() and 1 <= int(cel) <= len(prywatne):
                do_usuniecia = prywatne[int(cel) - 1]
            elif cel in prywatne:
                do_usuniecia = cel

            if do_usuniecia:
                prywatne.remove(do_usuniecia)
                zapisz_prywatne_swiaty(prywatne)
                odswiez_liste_swiatow()
                console.print(f"[green]Usunięto świat {do_usuniecia.capitalize()} z lokalnej listy.[/green]")
            else:
                console.print("[red]Nie znaleziono takiego świata na liście prywatnej.[/red]")

        elif wybor == "3":
            if not prywatne:
                console.print("[yellow]Brak światów do przetestowania.[/yellow]")
                continue
            tabela = Table(title="Test API światów prywatnych")
            tabela.add_column("Świat", style="bold cyan")
            tabela.add_column("Status API")
            with console.status("[bold cyan]Sprawdzanie endpointów...[/bold cyan]"):
                for nazwa in prywatne:
                    ok, komunikat = testuj_api_swiata(nazwa)
                    kolor = "green" if ok else "red"
                    tabela.add_row(nazwa.capitalize(), f"[{kolor}]{komunikat}[/{kolor}]")
            console.print(tabela)

        elif wybor == "4":
            with console.status(f"[bold cyan]Skanowanie {len(KANDYDACI_PRYWATNE)} światów prywatnych...[/bold cyan]"):
                znalezione, nowe = skanuj_i_zapisz_prywatne_swiaty()

            if not znalezione:
                console.print("[yellow]Nie znaleziono żadnych światów z aktywnym publicznym API.[/yellow]")
                continue

            tabela = Table(title=f"Wykryte światy prywatne z aktywnym API ({len(znalezione)})")
            tabela.add_column("Świat", style="bold cyan")
            tabela.add_column("Online", justify="right", style="bold")
            tabela.add_column("Status zapisu")

            nowe_zbior = set(nowe)
            for nazwa, online in znalezione:
                status = "[green]Dodano (nowy)[/green]" if nazwa in nowe_zbior else "[dim]Już zapisany[/dim]"
                tabela.add_row(nazwa.capitalize(), str(online), status)

            console.print(tabela)
            console.print(f"[bold green]Zaktualizowano plik data/swiaty_prywatne.json[/bold green] (nowe światy: {len(nowe)}).")


def menu_glowne():
    while True:
        liczba_priv = len(wczytaj_prywatne_swiaty())
        etykieta_priv = f" [dim](aktywne: {liczba_priv})[/dim]" if liczba_priv else ""

        console.print(
            Panel.fit(
                "[bold green]1.[/bold green] [green]Status na żywo[/green] [dim](wszystkie / publiczne / prywatne)[/dim]\n"
                "[bold green]2.[/bold green] [green]Sprawdź przedział poziomowy, profesje i moby[/green] [dim](na żywo)[/dim]\n"
                "[bold yellow]3.[/bold yellow] [yellow]Historia populacji[/yellow] [dim](średnie ze wszystkich pomiarów)[/dim]\n"
                "[bold yellow]4.[/bold yellow] [yellow]Historia przedziałów poziomowych i profesji[/yellow] [dim](z JSON)[/dim]\n"
                "[bold cyan]5.[/bold cyan] [cyan]Zapisz ręcznie aktualną migawkę do plików JSON[/cyan]\n"
                f"[bold cyan]6.[/bold cyan] [cyan]Zarządzaj światami prywatnymi[/cyan]{etykieta_priv}\n"
                "[bold magenta]7.[/bold magenta] [magenta]Zaktualizuj bazę mobów z forum[/magenta] "
                "([yellow]Elity II[/yellow], [cyan]Herosi[/cyan], [magenta]Kolosi[/magenta], [red]Tytani[/red])\n"
                "[bold red]0.[/bold red] [red]Wyjście[/red]",
                title="[bold cyan]MargoWorlds CLI[/bold cyan]",
                border_style="cyan",
            )
        )

        wybor = Prompt.ask("Wybierz opcję", choices=["0", "1", "2", "3", "4", "5", "6", "7"], default="1")

        if wybor == "0":
            console.print("[dim]Zamykanie MargoWorlds...[/dim]")
            break
        elif wybor == "1":
            pokaz_status_na_zywo()
        elif wybor == "2":
            menu_przedzialow()
        elif wybor == "3":
            pokaz_historie_populacji()
        elif wybor == "4":
            pokaz_historie_przedzialow()
        elif wybor == "5":
            with console.status("[bold cyan]Zbieranie migawki (publiczne + prywatne)...[/bold cyan]"):
                zbierz_migawke()
            console.print("[green]Zapisano migawkę do plików JSON![/green]")
        elif wybor == "6":
            menu_swiaty_prywatne()
        elif wybor == "7":
            try:
                console.print()
                aktualizuj_moby()
            except Exception as e:
                console.print(f"[red]Błąd podczas aktualizacji bazy mobów: {e}[/red]")


if __name__ == "__main__":
    menu_glowne()