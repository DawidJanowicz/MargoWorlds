import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from rich.console import Console
from rich.panel import Panel
from rich.prompt import Prompt
from rich.table import Table

from check_world import menu as menu_przedzialow
from clan_analyzer import menu_klanow
from collector import (
    PLIK_HISTORII,
    PLIK_PRZEDZIALOW,
    pobierz_dane_swiata,
    wczytaj_json,
    zbierz_migawke,
)
from config import (
    ETYKIETY_TYPOW,
    PROFESJE,
    PRZEDZIALY_KLUCZE,
    SWIATY,
    SWIATY_INFO,
    formatuj_swiat_rich,
)

console = Console()


def pokaz_status_na_zywo():
    start = time.time()
    wyniki = []

    with console.status("[bold cyan]Pobieranie statusu wszystkich światów...[/bold cyan]"):
        with ThreadPoolExecutor(max_workers=10) as executor:
            for swiat, online, _ in executor.map(pobierz_dane_swiata, SWIATY):
                wyniki.append((swiat, online))

    czas = round(time.time() - start, 2)
    wyniki.sort(key=lambda x: (x[1] is None, -(x[1] or 0)))

    tabela = Table(title=f"Status światów Margonem na żywo ({czas}s)", header_style="bold white")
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
    historia = wczytaj_json(PLIK_HISTORII, [])
    if not historia:
        console.print("[yellow]Brak zapisanych danych w historia_populacji.json.[/yellow]")
        return

    sumy = defaultdict(int)
    liczniki = defaultdict(int)

    for wpis in historia:
        for swiat, liczba in wpis.get("swiaty", {}).items():
            if isinstance(liczba, int):
                sumy[swiat] += liczba
                liczniki[swiat] += 1

    srednie = [
        (swiat, round(sumy[swiat] / liczniki[swiat], 1), liczniki[swiat])
        for swiat in sumy
        if liczniki[swiat] > 0
    ]
    srednie.sort(key=lambda x: x[1], reverse=True)

    pierwszy = historia[0]
    ostatni = historia[-1]
    tabela = Table(
        title=f"Średnia populacja ({len(historia)} pomiarów: {pierwszy['data']} -> {ostatni['data']})"
    )
    tabela.add_column("Świat")
    tabela.add_column("Śr. online", justify="right", style="bold")
    tabela.add_column("Liczba próbek", justify="right", style="dim")

    for swiat, sr, probki in srednie:
        tabela.add_row(formatuj_swiat_rich(swiat), str(sr), str(probki))

    console.print(tabela)


def pokaz_historie_przedzialow():
    historia = wczytaj_json(PLIK_PRZEDZIALOW, [])
    if not historia:
        console.print("[yellow]Brak danych w historia_przedzialow.json. Uruchom najpierw zbieranie migawki.[/yellow]")
        return

    wybor = Prompt.ask(
        "Podaj nazwę świata do analizy historycznej przedziałów (np. classic)",
        default="classic",
    ).strip().lower()

    if wybor not in SWIATY:
        console.print(f"[red]Nieznany świat: {wybor}[/red]")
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
        console.print(f"[yellow]Brak poprawnych próbek dla świata {wybor}.[/yellow]")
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


def menu_glowne():
    while True:
        console.print(
            Panel.fit(
                "[bold]1.[/bold] Status na żywo (wszystkie światy)\n"
                "[bold]2.[/bold] Sprawdź przedział poziomowy i profesje (na żywo)\n"
                "[bold]3.[/bold] Analiza rywalizacji i dominacji klanowej (na żywo)\n"
                "[bold]4.[/bold] Historia populacji (średnie ze wszystkich pomiarów)\n"
                "[bold]5.[/bold] Historia przedziałów poziomowych i profesji (z JSON)\n"
                "[bold]6.[/bold] Zapisz ręcznie aktualną migawkę do obu plików JSON\n"
                "[bold]0.[/bold] Wyjście",
                title="[bold cyan]MargoWorlds CLI[/bold cyan]",
                border_style="cyan",
            )
        )

        wybor = Prompt.ask("Wybierz opcję", choices=["0", "1", "2", "3", "4", "5", "6"], default="1")

        if wybor == "0":
            console.print("[dim]Zamykanie MargoWorlds...[/dim]")
            break
        elif wybor == "1":
            pokaz_status_na_zywo()
        elif wybor == "2":
            menu_przedzialow()
        elif wybor == "3":
            menu_klanow()
        elif wybor == "4":
            pokaz_historie_populacji()
        elif wybor == "5":
            pokaz_historie_przedzialow()
        elif wybor == "6":
            with console.status("[bold cyan]Zbieranie migawki...[/bold cyan]"):
                zbierz_migawke()
            console.print("[green]Zapisano migawkę do obu plików JSON![/green]")


if __name__ == "__main__":
    menu_glowne()