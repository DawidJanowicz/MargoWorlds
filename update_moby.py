import json
import os
import re
import time
from urllib.parse import urljoin
import requests
from bs4 import BeautifulSoup

HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
PLIK_MOBY = "data/moby.json"

WATKI = {
    "elita_ii": "https://forum.margonem.pl/?task=forum&show=posts&id=514805",
    "herosi": "https://forum.margonem.pl/?task=forum&show=posts&id=514740",
    "kolosi": "https://forum.margonem.pl/?task=forum&show=posts&id=514732",
    "tytani": "https://forum.margonem.pl/?task=forum&show=posts&id=514733",
}

MIN_OCZEKIWANE = {
    "elita_ii": 70,
    "herosi": 15,
    "kolosi": 8,
    "tytani": 8,
}

WZORZEC_BLOKOWY = re.compile(
    r"(?:^|\n)([^\n\r]{2,55})\n-\n[A-ZĄĆĘŁŃÓŚŹŻa-ząćęłńóśźż /]+,\s*(\d{1,3})\s*lvl",
    re.UNICODE | re.IGNORECASE,
)

WZORZEC_NAWIAS = re.compile(
    r"(?:^|\n)\s*(?:\d+\.\s*)?([A-ZĄĆĘŁŃÓŚŹŻ][^\(\)\r\n]{1,55}?)\s*\(\s*(\d{1,3})\s*lvl\s*\)",
    re.UNICODE | re.IGNORECASE,
)


def pobierz_strone(sesja, url):
    resp = sesja.get(url, timeout=15)
    resp.raise_for_status()
    return BeautifulSoup(resp.text, "html.parser")


def znajdz_linki_stron(soup, bazowy_url):
    watek_id_match = re.search(r"id=(\d+)", bazowy_url)
    watek_id = watek_id_match.group(1) if watek_id_match else ""

    linki = {bazowy_url}
    for a in soup.find_all("a", href=True):
        href = a["href"]
        if f"id={watek_id}" in href and ("offset=" in href or "p=" in href or "page=" in href):
            pelny = urljoin("https://forum.margonem.pl/", href).split("#")[0]
            linki.add(pelny)

    return sorted(linki)


def wyciagnij_posty_ekipy(soup):
    linie = [l.strip() for l in soup.get_text("\n").splitlines() if l.strip()]
    caly_tekst = "\n".join(linie)

    teksty_ekipy = []
    fragmenty = caly_tekst.split("\nEkipa Garmory\n")
    for frag in fragmenty[1:]:
        koniec = re.search(r"\n(?:cytuj|ID:\d+)\n", frag)
        tresc_posta = frag[: koniec.start()] if koniec else frag
        if tresc_posta:
            teksty_ekipy.append(tresc_posta)

    return teksty_ekipy


def parsuj_moby_z_tekstu(teksty):
    znalezione = {}
    ignoru_prefiksy = (
        "przedział",
        "poziom",
        "strona",
        "spis",
        "typ ataku",
        "występowanie",
        "dojście",
        "szablon",
    )

    for tekst in teksty:
        for wzorzec in (WZORZEC_BLOKOWY, WZORZEC_NAWIAS):
            for nazwa, lvl_str in wzorzec.findall(tekst):
                czysta_nazwa = re.sub(r"\s+", " ", nazwa).strip(" -•*:")
                if czysta_nazwa.lower().startswith(ignoru_prefiksy):
                    continue
                lvl = int(lvl_str)
                if len(czysta_nazwa) >= 2 and 1 <= lvl <= 500:
                    znalezione[czysta_nazwa] = lvl

    return [
        {"nazwa": nazwa, "poziom": poziom}
        for nazwa, poziom in sorted(znalezione.items(), key=lambda x: (x[1], x[0]))
    ]


def aktualizuj_moby():
    sesja = requests.Session()
    sesja.headers.update(HEADERS)

    wynik = {}

    for kategoria, bazowy_url in WATKI.items():
        print(f"Pobieranie kategorii: {kategoria}...")
        soup_1 = pobierz_strone(sesja, bazowy_url)
        strony_urls = znajdz_linki_stron(soup_1, bazowy_url)

        wszystkie_teksty = wyciagnij_posty_ekipy(soup_1)

        for url_strony in strony_urls:
            if url_strony == bazowy_url:
                continue
            time.sleep(0.8)
            soup_n = pobierz_strone(sesja, url_strony)
            wszystkie_teksty.extend(wyciagnij_posty_ekipy(soup_n))

        lista_mobow = parsuj_moby_z_tekstu(wszystkie_teksty)
        wynik[kategoria] = lista_mobow
        print(f"  -> Znaleziono {len(lista_mobow)} pozycji (postów Ekipy Garmory: {len(wszystkie_teksty)})")

    braki = [
        f"{kat} ({len(wynik[kat])} < {MIN_OCZEKIWANE[kat]})"
        for kat in WATKI
        if len(wynik[kat]) < MIN_OCZEKIWANE[kat]
    ]

    if not braki:
        os.makedirs(os.path.dirname(PLIK_MOBY), exist_ok=True)
        with open(PLIK_MOBY, "w", encoding="utf-8") as f:
            json.dump(wynik, f, ensure_ascii=False, indent=2)
        print(f"\nZapisano kompletną listę do {PLIK_MOBY}!")
    else:
        print(f"\nOstrzeżenie: zbyt mało pozycji dla {', '.join(braki)} — nie nadpisano {PLIK_MOBY}.")


if __name__ == "__main__":
    aktualizuj_moby()