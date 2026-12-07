import time
import requests

HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}

SWIATY_INFO = {
    "aether":  {"typ": "zwykly",  "kolor": "gold1"},
    "aldous":  {"typ": "zwykly",  "kolor": "gold1"},
    "berufs":  {"typ": "pvp",     "kolor": "bold red"},
    "brutal":  {"typ": "pvp",     "kolor": "bold red"},
    "classic": {"typ": "zwykly",  "kolor": "gold1"},
    "fobos":   {"typ": "zwykly",  "kolor": "gold1"},
    "gefion":  {"typ": "zwykly",  "kolor": "gold1"},
    "gordion": {"typ": "zwykly",  "kolor": "gold1"},
    "hutena":  {"typ": "zwykly",  "kolor": "gold1"},
    "jaruna":  {"typ": "zwykly",  "kolor": "gold1"},
    "katahha": {"typ": "zwykly",  "kolor": "gold1"},
    "lelwani": {"typ": "zwykly",  "kolor": "gold1"},
    "luvia":   {"typ": "zwykly",  "kolor": "gold1"},
    "majuna":  {"typ": "bez_pvp", "kolor": "bold green"},
    "nomada":  {"typ": "zwykly",  "kolor": "gold1"},
    "perkun":  {"typ": "pvp",     "kolor": "bold red"},
    "tarhuna": {"typ": "zwykly",  "kolor": "gold1"},
    "telawel": {"typ": "zwykly",  "kolor": "gold1"},
    "tempest": {"typ": "zwykly",  "kolor": "gold1"},
    "zemyna":  {"typ": "zwykly",  "kolor": "gold1"},
    "zorza":   {"typ": "zwykly",  "kolor": "gold1"},
}

SWIATY = list(SWIATY_INFO.keys())

ETYKIETY_TYPOW = {
    "pvp": "PvP",
    "zwykly": "Zwykły",
    "bez_pvp": "Bez PvP",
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


def formatuj_swiat_rich(swiat):
    info = SWIATY_INFO.get(swiat.lower(), {"kolor": "bold cyan"})
    return f"[{info['kolor']}]{swiat.capitalize()}[/{info['kolor']}]"


def pobierz_surowy_online(swiat, proby=3):
    url = f"https://staticinfo.margonem.pl/online/{swiat}.json"
    for proba in range(proby):
        try:
            resp = requests.get(url, headers=HEADERS, timeout=10)
            resp.raise_for_status()
            return resp.json()
        except (requests.RequestException, ValueError):
            if proba < proby - 1:
                time.sleep(0.4 * (proba + 1))
    return None


def wyciagnij_lvl(gracz):
    lvl = gracz.get("l")
    if isinstance(lvl, int):
        return lvl
    if isinstance(lvl, str) and lvl.isdigit():
        return int(lvl)
    return None


def wyciagnij_klan(gracz):
    for klucz in ("g", "clan", "c", "guild"):
        wartosc = gracz.get(klucz)
        if isinstance(wartosc, str) and wartosc.strip():
            return wartosc.strip()
    return ""