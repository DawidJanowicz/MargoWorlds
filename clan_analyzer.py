from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from rich.console import Console
from rich.table import Table

from check_world import analizuj_graczy_w_przedziale, pobierz_dane_swiata, pobierz_przedzial
from config import SWIATY, formatuj_swiat_rich

console = Console()
PROG_DOMINACJI = 3


def analizuj_klany_na_swiecie(wybrany_swiat):
    min_lvl, max_lvl = pobierz_przedzial()
    online = pobierz_dane_swiata(wybrany_swiat)

    if online is None:
        console.print(f"[red]Błąd pobierania danych dla {wybrany_swiat}.[/red]")
        return

    pasujacy = analizuj_graczy_w_przedziale(online, min_lvl, max_lvl)
    etykieta = f"{min_lvl}-{max_lvl}" if max_lvl < 999 else f"{min_lvl}+"

    console.print(
        f"\nDominacja klanowa: {formatuj_swiat_rich(wybrany_swiat)} | "
        f"Przedział [bold]{etykieta}[/bold] (graczy w przedziale: [bold]{len(pasujacy)}[/bold] / {len(online)})"
    )

    if not pasujacy:
        console.print("[yellow]Brak graczy w tym przedziale poziomowym.[/yellow]")
        return

    poziomy_klanow = defaultdict(list)
    bez_klanu = 0

    for g in pasujacy:
        klan = (g.get("g") or "").strip()
        lvl = g.get("l")
        if klan and isinstance(lvl, int):
            poziomy_klanow[klan].append(lvl)
        else:
            bez_klanu += 1

    w_klanach = len(pasujacy) - bez_klanu
    pct_klanowi = round((w_klanach / len(pasujacy)) * 100, 1)
    console.print(
        f"Zrzeszeni w klanach: [bold]{w_klanach}[/bold] ({pct_klanowi}%) | "
        f"Gracze solo: [bold]{bez_klanu}[/bold] ({round(100 - pct_klanowi, 1)}%)"
    )

    if not poziomy_klanow:
        console.print("[yellow]Żaden z zalogowanych graczy w tym przedziale nie należy do klanu.[/yellow]")
        return

    posortowane = sorted(poziomy_klanow.items(), key=lambda x: len(x[1]), reverse=True)

    tabela = Table(header_style="bold white")
    tabela.add_column("Klan")
    tabela.add_column("Online", justify="right")
    tabela.add_column("Udział", justify="right")
    tabela.add_column("Śr. lvl", justify="right")
    tabela.add_column("Status")

    for klan, lvle in posortowane:
        ilosc = len(lvle)
        udzial = round((ilosc / len(pasujacy)) * 100, 1)
        sr_lvl = round(sum(lvle) / ilosc, 1)
        status = "[bold green]Dominuje[/bold green]" if ilosc >= PROG_DOMINACJI else "[dim]< 3 graczy[/dim]"
        tabela.add_row(klan, str(ilosc), f"{udzial}%", str(sr_lvl), status)

    console.print(tabela)


def porownaj_dominacje_na_swiatach():
    min_lvl, max_lvl = pobierz_przedzial()
    etykieta = f"{min_lvl}-{max_lvl}" if max_lvl < 999 else f"{min_lvl}+"

    wyniki = []
    with console.status(f"[bold cyan]Skanowanie dominacji klanowej ({etykieta}) na 21 światach...[/bold cyan]"):
        with ThreadPoolExecutor(max_workers=10) as executor:
            for swiat, online in zip(SWIATY, executor.map(pobierz_dane_swiata, SWIATY)):
                if not online:
                    continue
                pasujacy = analizuj_graczy_w_przedziale(online, min_lvl, max_lvl)
                klany = Counter(
                    (g.get("g") or "").strip()
                    for g in pasujacy
                    if (g.get("g") or "").strip()
                )
                if klany and klany.most_common(1)[0][1] >= PROG_DOMINACJI:
                    top_nazwa, top_ilosc = klany.most_common(1)[0]
                    pct = round((top_ilosc / len(pasujacy)) * 100, 1)
                else:
                    top_nazwa, top_ilosc, pct = "Brak dominacji (< 3 os.)", 0, 0.0
                wyniki.append((swiat, len(pasujacy), top_nazwa, top_ilosc, pct))

    wyniki.sort(key=lambda x: x[4], reverse=True)

    tabela = Table(title=f"Dominacja klanowa na światach (przedział {etykieta}, min. {PROG_DOMINACJI} os.)")
    tabela.add_column("Świat")
    tabela.add_column("Dominujący klan")
    tabela.add_column("W przedziale", justify="right")
    tabela.add_column("Udział", justify="right")

    for swiat, wszyscy, klan, ilosc, pct in wyniki:
        udzial_str = f"{ilosc}/{wszyscy} ({pct}%)" if ilosc > 0 else "-"
        tabela.add_row(formatuj_swiat_rich(swiat), klan, str(wszyscy), udzial_str)

    console.print(tabela)


def menu_klanow():
    while True:
        console.print("\n[bold cyan]=== ANALIZA RYWALIZACJI KLANOWEJ ===[/bold cyan]")
        for i, swiat in enumerate(SWIATY, start=1):
            console.print(f"{i:2}. {formatuj_swiat_rich(swiat):<22}", end="  ")
            if i % 3 == 0:
                console.print()
        console.print("\n[bold]99.[/bold] Ranking dominacji na WSZYSTKICH 21 światach")
        console.print("[bold] 0.[/bold] Powrót do menu głównego")

        wybor = input("\nWybierz numer świata (lub nazwę / 99): ").strip().lower()

        if wybor in ("0", "powrot", "wyjscie"):
            break
        elif wybor == "99":
            porownaj_dominacje_na_swiatach()
        elif wybor.isdigit() and 1 <= int(wybor) <= len(SWIATY):
            analizuj_klany_na_swiecie(SWIATY[int(wybor) - 1])
        elif wybor in SWIATY:
            analizuj_klany_na_swiecie(wybor)
        else:
            console.print("[red]Nieprawidłowy wybór, spróbuj ponownie.[/red]")


if __name__ == "__main__":
    menu_klanow()