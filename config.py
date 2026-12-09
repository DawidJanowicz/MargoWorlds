import json
import os
import time
from concurrent.futures import ThreadPoolExecutor
import requests
from rich.prompt import Prompt

HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
PLIK_PRYWATNE = "data/swiaty_prywatne.json"

_SESJA = requests.Session()
_SESJA.headers.update(HEADERS)

BAZOWE_SWIATY_INFO = {
    "aether":  {"typ": "zwykly",    "kolor": "gold1"},
    "aldous":  {"typ": "zwykly",    "kolor": "gold1"},
    "berufs":  {"typ": "pvp",       "kolor": "bold red"},
    "brutal":  {"typ": "pvp",       "kolor": "bold red"},
    "classic": {"typ": "zwykly",    "kolor": "gold1"},
    "fobos":   {"typ": "zwykly",    "kolor": "gold1"},
    "gefion":  {"typ": "zwykly",    "kolor": "gold1"},
    "gordion": {"typ": "zwykly",    "kolor": "gold1"},
    "hutena":  {"typ": "zwykly",    "kolor": "gold1"},
    "jaruna":  {"typ": "zwykly",    "kolor": "gold1"},
    "katahha": {"typ": "zwykly",    "kolor": "gold1"},
    "lelwani": {"typ": "zwykly",    "kolor": "gold1"},
    "luvia":   {"typ": "zwykly",    "kolor": "gold1"},
    "majuna":  {"typ": "bez_pvp",   "kolor": "bold green"},
    "nerthus": {"typ": "fabularny", "kolor": "bold magenta"},
    "nomada":  {"typ": "zwykly",    "kolor": "gold1"},
    "perkun":  {"typ": "pvp",       "kolor": "bold red"},
    "tarhuna": {"typ": "zwykly",    "kolor": "gold1"},
    "telawel": {"typ": "zwykly",    "kolor": "gold1"},
    "tempest": {"typ": "zwykly",    "kolor": "gold1"},
    "zemyna":  {"typ": "zwykly",    "kolor": "gold1"},
    "zorza":   {"typ": "zwykly",    "kolor": "gold1"},
}

DOMYSLNE_PRYWATNE = (
    "hades",
    "helios",
    "inferno",
    "legion",
    "mordor",
    "nexos",
    "orchidea",
    "pandora",
    "syberia",
    "unia",
    "valhalla",
)

KANDYDACI_PRYWATNE = (
    "unia", "syberia", "pandora", "thalassa", "orchidea", "mordor", "inferno",
    "nemezis", "nexos", "deimos", "styx", "arkadia", "efez", "valhalla",
    "helios", "kronos", "orion", "hyperion", "tytan", "ares", "apollo",
    "zeus", "hades", "atena", "odys", "legion", "feniks", "dragon",
    "shadow", "darkness", "eclipse", "infinity", "genesis", "avalon",
    "camelot", "atlantyda", "asgard", "midgard", "ragnarok", "eldorado",
    "nirvana", "utopia", "zenit", "alfa", "omega", "delta", "sigma",
    "nova", "vega", "rigel", "syriusz",
)

ETYKIETY_TYPOW = {
    "pvp": "PvP",
    "zwykly": "Zwykły",
    "bez_pvp": "Bez PvP",
    "fabularny": "Fabularny",
    "prywatny": "Prywatny",
}

PROFESJE = {
    "w": "Wojownik",
    "p": "Paladyn",
    "b": "Tancerz ostrzy",
    "h": "Łowca",
    "t": "Tropiciel",
    "m": "Mag",
}

PRZEDZIALY_KLUCZE = (
    "1-50", "51-100", "101-150", "151-200", "201-250", "251-299", "300+"
)


def wczytaj_prywatne_swiaty():
    polaczone = set(DOMYSLNE_PRYWATNE)
    if os.path.exists(PLIK_PRYWATNE):
        try:
            with open(PLIK_PRYWATNE, "r", encoding="utf-8") as f:
                dane = json.load(f)
                if isinstance(dane, list):
                    for s in dane:
                        wyczyszczone = str(s).strip().lower()
                        if wyczyszczone and wyczyszczone not in BAZOWE_SWIATY_INFO:
                            polaczone.add(wyczyszczone)
        except (json.JSONDecodeError, OSError):
            pass
    return sorted(polaczone)


def zapisz_prywatne_swiaty(lista_swiatow):
    os.makedirs(os.path.dirname(PLIK_PRYWATNE), exist_ok=True)
    oczyszczone = sorted(
        {
            str(s).strip().lower()
            for s in lista_swiatow
            if str(s).strip() and str(s).strip().lower() not in BAZOWE_SWIATY_INFO
        }
    )
    with open(PLIK_PRYWATNE, "w", encoding="utf-8") as f:
        json.dump(oczyszczone, f, ensure_ascii=False, indent=2)


def zbuduj_mape_swiatow():
    mapa = dict(BAZOWE_SWIATY_INFO)
    for priv in wczytaj_prywatne_swiaty():
        if priv not in mapa:
            mapa[priv] = {"typ": "prywatny", "kolor": "bold cyan"}
    return mapa


SWIATY_INFO = zbuduj_mape_swiatow()
SWIATY = list(SWIATY_INFO.keys())


def odswiez_liste_swiatow():
    SWIATY_INFO.clear()
    SWIATY_INFO.update(zbuduj_mape_swiatow())
    SWIATY.clear()
    SWIATY.extend(SWIATY_INFO.keys())


def wybierz_zakres_swiatow(console):
    prywatne = wczytaj_prywatne_swiaty()
    publiczne = list(BAZOWE_SWIATY_INFO.keys())

    if not prywatne:
        return publiczne, "Publiczne"

    console.print(
        f"\n[bold]Zakres światów:[/bold] "
        f"[bold]1.[/bold] Wszystkie ({len(publiczne) + len(prywatne)}) · "
        f"[bold]2.[/bold] Publiczne ({len(publiczne)}) · "
        f"[bold]3.[/bold] Prywatne ({len(prywatne)})"
    )
    tryb = Prompt.ask("Wybierz zakres", choices=["1", "2", "3"], default="1")

    if tryb == "2":
        return publiczne, "Publiczne"
    if tryb == "3":
        return prywatne, "Prywatne"
    return publiczne + prywatne, "Wszystkie"


def testuj_api_swiata(nazwa_swiata):
    """Sprawdza, czy świat prywatny wystawia poprawny JSON z listą graczy online."""
    nazwa = nazwa_swiata.strip().lower()
    url = f"https://staticinfo.margonem.pl/online/{nazwa}.json"
    try:
        resp = _SESJA.get(url, timeout=10)
        if resp.status_code != 200:
            return False, f"Błąd HTTP {resp.status_code} (świat nie istnieje lub API jest prywatne)"
        dane = resp.json()
        if not isinstance(dane, list):
            return False, "Nieprawidłowy format odpowiedzi JSON (oczekiwano listy graczy)"
        return True, f"Dostępny (aktualnie online: {len(dane)} graczy)"
    except ValueError:
        return False, "Odpowiedź serwera nie jest poprawnym plikiem JSON"
    except requests.RequestException as e:
        return False, f"Błąd połączenia z API: {e}"


def skanuj_i_zapisz_prywatne_swiaty():
    """Skanuje znaną pulę światów prywatnych, dopisuje dostępne do pliku i zwraca wyniki."""
    kandydaci = [s for s in KANDYDACI_PRYWATNE if s not in BAZOWE_SWIATY_INFO]

    def sprawdz_kandydata(nazwa):
        url = f"https://staticinfo.margonem.pl/online/{nazwa}.json"
        for proba in range(2):
            try:
                resp = _SESJA.get(url, timeout=10)
                if resp.status_code == 200:
                    dane = resp.json()
                    if isinstance(dane, list):
                        return nazwa, len(dane)
                return nazwa, None
            except (requests.RequestException, ValueError):
                if proba == 0:
                    time.sleep(1.0)
        return nazwa, None

    znalezione = []
    with ThreadPoolExecutor(max_workers=3) as executor:
        for nazwa, online in executor.map(sprawdz_kandydata, kandydaci):
            if online is not None:
                znalezione.append((nazwa, online))

    znalezione.sort(key=lambda x: x[1], reverse=True)

    obecne = set(wczytaj_prywatne_swiaty())
    nowe = [nazwa for nazwa, _ in znalezione if nazwa not in obecne]

    if znalezione:
        polaczone = obecne.union(nazwa for nazwa, _ in znalezione)
        zapisz_prywatne_swiaty(list(polaczone))
        odswiez_liste_swiatow()

    return znalezione, nowe


def formatuj_swiat_rich(swiat):
    info = SWIATY_INFO.get(swiat.lower(), {"kolor": "bold cyan"})
    return f"[{info['kolor']}]{swiat.capitalize()}[/{info['kolor']}]"


def pobierz_surowy_online(swiat, proby=4):
    url = f"https://staticinfo.margonem.pl/online/{swiat.lower()}.json"
    for proba in range(proby):
        try:
            resp = _SESJA.get(url, timeout=12)
            resp.raise_for_status()
            return resp.json()
        except (requests.RequestException, ValueError):
            if proba < proby - 1:
                time.sleep(0.8 * (proba + 1))
    return None


def wyciagnij_lvl(gracz):
    lvl = gracz.get("l")
    if isinstance(lvl, int):
        return lvl
    if isinstance(lvl, str) and lvl.isdigit():
        return int(lvl)
    return None
