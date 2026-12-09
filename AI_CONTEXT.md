# AI_CONTEXT.md — Specyfikacja projektu i danych MargoWorlds (dla AI / LLM)

Ten dokument zawiera kompletny kontekst techniczny, strukturę plików, schematy JSON, reguły przetwarzania danych oraz klasyfikację serwerów dla projektu **MargoWorlds** (monitor populacji gry MMORPG **Margonem**). Załącz ten plik wraz ze zbiorami z katalogu `data/`, aby przeprowadzić rzetelną analizę danych lub rozbudować projekt.

---

## 1. Architektura i przepływ danych

- **Źródło danych:** Oficjalne, publiczne pliki JSON udostępniane przez API gry pod adresem `https://staticinfo.margonem.pl/online/{nazwa_swiata}.json`.
- **Harmonogram zbierania:** GitHub Actions (`.github/workflows/scrape.yml`) uruchamia `collector.py` co 2 godziny w 17. minucie godziny (`cron: '17 */2 * * *'`), zapisując znaczniki czasu w strefie polskiej (`Europe/Warsaw`).
- **Retencja i kompresja archiwum (`compact_data.py`):**
  - Pomiary z **ostatnich 30 dni** zachowują pełną szczegółowość (próbki co 2 godziny).
  - Pomiary **starsze niż 30 dni** są automatycznie agregowane do **1 uśrednionego rekordu na dobę** (znacznik `YYYY-MM-DD 12:00`, wartości zaokrąglone do 1 miejsca po przecinku).
- **Warstwa prezentacji i narzędzia:**
  - **Dashboard WWW (GitHub Pages):** `index.html`, `style.css`, `app.js` (wykresy Chart.js + podgląd graczy na żywo).
  - **Panel CLI (Python):** `main.py`, `check_world.py`, `config.py`, `update_moby.py`.

---

## 2. Struktura plików projektu

```text
MargoWorlds/
├── .github/workflows/scrape.yml            # Harmonogram GitHub Actions (co 2h)
├── data/
│   ├── historia_populacji.json             # Historia populacji 21 światów publicznych
│   ├── historia_populacji_prywatne.json    # Historia populacji światów prywatnych
│   ├── historia_przedzialow.json           # Historia przedziałów i profesji (publiczne)
│   ├── historia_przedzialow_prywatne.json  # Historia przedziałów i profesji (prywatne)
│   └── moby.json                           # Baza Elit II, Herosów, Kolosów i Tytanów
├── AI_CONTEXT.md                           # Ten plik (kontekst i schematy dla LLM)
├── README.md                               # Dokumentacja główna projektu
├── app.js                                  # Logika dashboardu WWW i wykresów
├── check_world.py                          # Analiza przedziałów, profesji i mobów w CLI
├── collector.py                            # Skrypt zapisujący migawki danych do data/
├── compact_data.py                         # Agregacja wpisów starszych niż 30 dni
├── config.py                               # Lista światów, sesja HTTP, obsługa prywatnych
├── index.html                              # Struktura strony dashboardu WWW
├── main.py                                 # Menu główne CLI (rich)
├── requirements.txt                        # Zależności Pythona
├── style.css                               # Style dashboardu WWW
└── update_moby.py                          # Scraper bazy mobów z forum Margonem
```

---

## 3. Schematy plików JSON

### A. `historia_populacji.json` i `historia_populacji_prywatne.json`

Lista obiektów chronologicznych reprezentujących kolejne pomiary:

```json
[
  {
    "data": "2026-12-08 19:17",
    "czy_weekend": false,
    "swiaty": {
      "aldous": 214,
      "berufs": 189,
      "brutal": null
    }
  }
]
```

- `data` (`string`): znacznik czasu w formacie `YYYY-MM-DD HH:MM` (`Europe/Warsaw`).
- `czy_weekend` (`boolean`): `true` dla soboty i niedzieli (lub dnia obejmującego weekend po kompresji), `false` dla dni roboczych (poniedziałek–piątek).
- `swiaty` (`object`): słownik `nazwa_swiata -> liczba_graczy` (`int`, `float` dla rekordów skompresowanych dobowo lub `null`).

### B. `historia_przedzialow.json` i `historia_przedzialow_prywatne.json`

Lista obiektów chronologicznych z zagnieżdżonym podziałem na światy, przedziały poziomowe oraz profesje:

```json
[
  {
    "data": "2026-12-08 19:17",
    "czy_weekend": false,
    "swiaty": {
      "aldous": {
        "1-29": { "suma": 18, "w": 4, "p": 3, "b": 2, "h": 3, "t": 2, "m": 4 },
        "30-49": { "suma": 25, "w": 5, "p": 4, "b": 4, "h": 4, "t": 3, "m": 5 }
      }
    }
  }
]
```

**Mapowanie kodów profesji:**
- `w` — Wojownik
- `p` — Paladyn
- `b` — Tancerz Ostrzy
- `h` — Łowca
- `t` — Tropiciel
- `m` — Mag
- `suma` — łączna liczba graczy w przedziale (`w + p + b + h + t + m`).

### C. `moby.json`

Słownik kategorii przeciwników i ich poziomów:

```json
{
  "elita_ii": [{ "nazwa": "Mushita", "poziom": 23 }],
  "herosi": [{ "nazwa": "Domina Ecclesiae", "poziom": 21 }],
  "kolosi": [{ "nazwa": "Mamlambo", "poziom": 35 }],
  "tytani": [{ "nazwa": "Orla/Dziewicza Orlica", "poziom": 51 }]
}
```

---

## 4. Krytyczne zasady analizy danych (reguły dla LLM)

1. **Rozróżnienie `null` oraz `0`:**
   - **`null`** oznacza błąd sieciowy, timeout lub brak odpowiedzi endpointu API dla danego serwera podczas pomiaru (np. przerwa techniczna).
   - **`0`** oznacza poprawny odczyt API, przy którym na serwerze faktycznie nie było zalogowanych graczy.
   - **Wymóg obliczeniowy:** Przy wyliczaniu średnich, median, odchyleń standardowych i rankingów dla konkretnego świata **bezwzględnie ignoruj wartości `null`** (nie zamieniaj ich na `0`).
2. **Łączenie światów publicznych i prywatnych:**
   - Pliki `*_populacji.json` i `*_populacji_prywatne.json` są generowane w tym samym przebiegu `collector.py` z identycznym kluczem `data`. Aby uzyskać pełny obraz całej gry w danej chwili, łącz słowniki `swiaty` po wartości pola `data`.
3. **Analiza godzinowa a kompresja dobowo-uśredniona:**
   - Rekordy starsze niż 30 dni mają sztuczny znacznik godziny `12:00` (wynik działania `compact_data.py`). Przy badaniu rozkładu aktywności w ciągu doby (wyznaczanie godzin szczytu i najniższego ruchu) analizuj wyłącznie próbki niezagregowane lub odfiltruj rekordy starsze niż 30 dni, aby nie zniekształcać statystyk dla godziny `12:00`.

---

## 5. Klasyfikacja serwerów

### Światy publiczne (21)
- **Zwykłe (częściowe PvP na wybranych mapach):** `aldous`, `berufs`, `brutal`, `classic`, `fobos`, `gefion`, `hutena`, `jaruna`, `katahha`, `lelwani`, `majuna`, `nomada`, `perkun`, `tarhuna`, `telawel`, `tempest`, `zemyna`, `zorza`
- **Bez PvP (Non-PvP):** `syberia`
- **Pełne PvP:** `inferno`, `nerthus` *(serwer RP / fabularny z odrębnym regulaminem)*

### Domyślne światy prywatne (11)
- `aether`, `arkadia`, `avalon`, `cronus`, `dream`, `elysium`, `majorka`, `mordor`, `pandora`, `rivendell`, `unia`