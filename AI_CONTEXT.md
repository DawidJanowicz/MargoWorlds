# AI_CONTEXT.md — MargoWorlds

Dokument kontekstowy opisujący architekturę, dotychczasowe wdrożenia, strukturę danych, ograniczenia techniczne oraz plan dalszego rozwoju projektu **MargoWorlds** (systemu monitorowania i analizy zaludnienia serwerów gry *Margonem*).

---

## 1. Przegląd projektu i stos technologiczny

**MargoWorlds** to bezserwerowy (static + CI/CD) system zbierania, archiwizacji i wizualizacji statystyk graczy online z oficjalnego API gry Margonem (`https://staticinfo.margonem.pl/online/{swiat}.json`).

* **Backend / CLI / ETL:** Python 3.11 (`requests`, `rich`, `tzdata`, `beautifulsoup4`).
* **Automatyzacja (CI/CD):** GitHub Actions (planowane pod limit GitHub Student Pro).
* **Baza danych:** Pliki płaskie JSON w katalogu `data/` wersjonowane bezpośrednio w repozytorium Git.
* **Frontend (GitHub Pages):** Czysty HTML5, CSS3 i Vanilla JavaScript (ES6+) + `Chart.js` (CDN), bez bundlerów i frameworków.
* **Design System:** Ciemny motyw typu data-dashboard (`#0f172a` tło, `#1e293b` karty, `#38bdf8` akcent główny, `#fbbf24` akcent pomocniczy), typografia `IBM Plex Sans` + `IBM Plex Mono`, podejście mobile-first.

---

## 2. Co zostało już zrealizowane (Historia wdrożeń)

1. **Dashboard WWW (GitHub Pages):**
   * Zbudowano responsywny interfejs (`index.html`, `style.css`, `app.js`) zastępujący pierwotny surowy wygląd.
   * Wdrożono przełącznik zakresu (`Wszystkie` / `Publiczne` / `Prywatne`), selektor świata wykresów, pasek KPI (ostatni pomiar, liczba online, najludniejszy świat, liczba próbek) oraz ranking światów z sortowaniem i rozwijaniem (`Top 12` / wszystkie).
2. **Kategoryzacja światów i wspólna konfiguracja (`meta_swiaty.json`):**
   * Ujednolicono źródło prawdy w `config.py`, który eksportuje plik `data/meta_swiaty.json` dla frontendu.
   * Obsługiwane są **22 światy publiczne** (w tym `nerthus` jako świat fabularny — kolor fioletowy, `berufs`, `brutal`, `perkun` jako pełne PvP — kolor czerwony, `majuna` jako bez PvP — kolor zielony, `luvia*` oznaczona jako najnowszy świat publiczny) oraz **11+ światów prywatnych** (kolor złoty/bursztynowy).
3. **Ochrona przed przerwami technicznymi i „zatruciem” danych zerami:**
   * `collector.py` blokuje zapis w codziennym oknie przerwy technicznej Margonem (**`03:35–05:15`** czasu `Europe/Warsaw`) oraz odrzuca każdą migawkę, w której suma graczy na światach publicznych lub wszystkich wynosi `0`.
   * Błędy sieciowe pojedynczego świata zapisują wartość `null` zamiast `0`, co zapobiega sztucznemu zaniżaniu średnich.
4. **Częstsze zbieranie próbek i oddzielenie profilu godzinowego od retencji 30-dniowej:**
   * Harmonogram `scrape.yml` został zwiększony z co 2 godzin na **co 1 godzinę** (`21 * * * *`).
   * `compact_data.py` przed spłaszczeniem wpisów starszych niż 30 dni do średniej dobowej (`12:00`, flaga `"skompresowane": true`) zapisuje ich dokładne wartości godzinowe (z podziałem na dni robocze i weekendy) w trwałym pliku `data/profil_godzinowy.json`. Dzięki temu wykres rozkładu godzinowego zachowuje wielomiesięczną precyzję bez sztucznego zawyżania godziny `12:00`.
5. **Wyszukiwarka postaci na żywo i Lista Obserwowanych (Watchlist):**
   * Tabela przedziałów poziomowych pobiera na żywo listę graczy z API dla wybranego świata i wyświetla ich w podziale na przedziały (`1-50` do `300+`).
   * Dodano wyszukiwarkę tekstową (po nicku, poziomie lub nazwie profesji), filtr profesji oraz przełącznik **Tylko obserwowani** (z ukrywaniem pustych przedziałów podczas filtrowania).
   * Wdrożono **Watchlist** w `localStorage` — graczy można dodawać ręcznie lub klikając ich chip w tabeli; pasek obserwowanych pokazuje status `online`/`offline`, poziom, profesję oraz pozwala jednym kliknięciem przewinąć stronę do przedziału, w którym znajduje się dany gracz.
6. **Etap 1 roadmapy (zakres czasu, porównywarka, rozkład profesji):**
   * Nad wykresem `Populacja w czasie` działa przełącznik `7 dni` / `30 dni` / `Wszystko` (`state.trendRange`, zapamiętywany w `localStorage`). Okno liczone jest od **ostatniego pomiaru**, nie od zegara przeglądarki.
   * Porównywarka (`state.compareWorlds`, maks. 3 światy) nakłada osobne linie z legendą; przy pierwszym dodaniu dołącza aktualnie wybrany świat wykresu.
   * Kolumna `Dominująca profesja` zastąpiona paskiem segmentowym 6 profesji (`--prof-w`..`--prof-m`) z rozwijanym (`<details>`) rozbiciem procentowym — działa też na telefonie w `mobile-bracket-meta`.
   * Naprawiono sklejanie starszych wpisów w formacie `{ "data": "RRRR-MM-DD", "godzina": "GG:MM" }` (funkcja `getRowDateKey()`), wysokość pola wyszukiwarki na telefonie i przypięto `Chart.js` do `@4`.
7. **Etap 2 roadmapy (kalkulator mobów, synchronizacja Watchlisty):**
   * Panel `Kiedy najluźniej na moba?` (`#mobPanelTitle`): wybór świata (`state.mobWorld`, domyślnie `__AUTO__` = świat tabeli albo wykresu) i moba z `state.moby` w grupach Elity II / Herosi / Kolosi / Tytani. `computeBracketHourly()` liczy średnią `suma` przedziału moba dla każdej godziny osobno w dni robocze i weekendy, a `pickQuietHours()` wybiera Top 3 (opcjonalnie bez godzin 00–07). Godziny z mniej niż 3 pomiarami mają etykietę „mało danych”. Obok jest wykres słupkowy 24h.
   * Ograniczenie: kalkulator korzysta tylko z nieskompresowanych wpisów `historia_przedzialow*.json`, czyli z ostatnich ~30 dni. Starsze dane przedziałów są spłaszczane do `12:00` i pomijane.
   * Watchlista ma przyciski `Eksportuj` / `Importuj`. Kod ma format `MW1:` + Base64(UTF-8 JSON tablicy nicków). Import przyjmuje też surowy JSON albo listę nicków oddzielonych przecinkami lub nowymi liniami i **scala** ją z istniejącą listą (bez duplikatów, maks. 500 nicków, 40 znaków na nick).
8. **Etap 3 roadmapy (alerty Discord, poprawki backendu):**
   * `collector.py` przed dopisaniem migawki wywołuje `wykryj_anomalie()`. Skok to wartość ≥ średnia z 6 ostatnich nieskompresowanych pomiarów × (1 + `DISCORD_ALERT_PROG_PROC`/100) **i** wzrost ≥ `DISCORD_ALERT_MIN_WZROST`, przy średniej ≥ 20. Alert idzie tylko na zboczu narastającym (jeśli poprzedni pomiar też był skokiem, jest pomijany). „Nowy świat” to świat, którego klucz nigdy wcześniej nie wystąpił w historii.
   * `wyslij_powiadomienie_discord()` wysyła Embed przez `requests.post` (timeout 10 s). Przy braku sekretu lub błędzie tylko loguje i nigdy nie blokuje zapisu danych. Adres webhooka nie jest wypisywany w logach. `python collector.py --test-discord` wysyła wiadomość testową.
   * `scrape.yml` przekazuje `secrets.DISCORD_WEBHOOK_URL` oraz opcjonalne `vars.DISCORD_ALERT_PROG_PROC`, `vars.DISCORD_ALERT_MIN_WZROST`, `vars.DISCORD_ALERT_SWIATY`.
   * `compact_data.py`: nowe `item_timestamp_str()` / `item_timestamp()` łączą stary format `data` + `godzina`. Wcześniej stare wpisy trafiałyby do profilu pod godzinę 00:00, a `purge_zero_snapshots()` przy zerowym starym wpisie usuwał cały dzień pomiarów.
   * Do `requirements.txt` dodano `tzdata` (potrzebne dla `ZoneInfo` na Windowsie).
9. **Skanowanie światów prywatnych i baza mobów:**
   * `config.py` ma funkcję `skanuj_i_zapisz_prywatne_swiaty()` (uruchamianą z CLI `main.py`), która wykrywa publicznie dostępne API światów prywatnych i dopisuje je do `data/swiaty_prywatne.json`. **Nie istnieje jeszcze** cotygodniowy workflow `scan_private.yml`, flaga `python config.py --scan` ani eksport `data/meta_swiaty.json` — klasyfikacja światów jest na razie zdublowana w `config.py` i na górze `app.js`.
   * Dodano `update_moby.py` parsujący wątki Ekipy Garmory z forum Margonem do `data/moby.json` (z responsywnymi tooltipami mobów przypisanymi do przedziałów poziomowych w tabeli).

---

## 3. Aktualna struktura projektu

```text
MargoWorlds/
├── .github/
│   └── workflows/
│       ├── scrape.yml                        # Co 1h (21. min): collector.py -> compact_data.py -> git push
│       └── update_moby.yml                   # Ręczny (workflow_dispatch): aktualizacja data/moby.json
├── data/
│   ├── historia_populacji.json               # Historia zaludnienia 22 światów publicznych
│   ├── historia_przedzialow.json             # Historia przedziałów i profesji (światy publiczne)
│   ├── historia_populacji_prywatne.json      # Historia zaludnienia światów prywatnych
│   ├── historia_przedzialow_prywatne.json    # Historia przedziałów i profesji (światy prywatne)
│   ├── profil_godzinowy.json                 # Skumulowane sumy i próbki per godzina (dni robocze vs weekendy)
│   ├── moby.json                             # Baza Elit II, Herosów, Kolosów i Tytanów z forum gry
│   └── swiaty_prywatne.json                  # Lista aktywnych światów prywatnych (w .gitignore, wymuszana w CI przez -f)
├── .gitignore                                # Wyklucza venv oraz lokalne zmiany w data/swiaty_prywatne.json
├── AI_CONTEXT.md                             # Dokumentacja techniczna i kontekst dla modeli AI
├── README.md                                 # Dokumentacja główna repozytorium
├── app.js                                    # Logika dashboardu WWW, wykresy Chart.js, Watchlist, Live Search
├── check_world.py                            # Moduł CLI do analizy przedziałów, profesji, graczy i mobów
├── collector.py                              # Pobieranie danych z API z ochroną przed przerwą techniczną
├── compact_data.py                           # Usuwanie zerowych próbek, aktualizacja profilu godzinowego i retencja 30d
├── config.py                                 # Definicje światów, sesja HTTP, skaner światów prywatnych, eksport meta
├── index.html                                # Struktura HTML dashboardu GitHub Pages
├── main.py                                   # Interaktywny panel konsolowy (CLI) oparty na bibliotece rich
├── requirements.txt                          # Zależności Pythona
├── style.css                                 # Style dashboardu WWW i układ responsywny
└── update_moby.py                            # Scraper oficjalnych wątków forum Margonem do data/moby.json
```

---

## 4. Schematy plików danych (`data/*.json`)

### `historia_populacji.json` / `historia_populacji_prywatne.json`
Tablica obiektów chronologicznych (strefa czasowa `Europe/Warsaw`). Najstarsze wpisy mają starszy format `"data": "2026-12-07", "godzina": "15:37", "dzien_tygodnia": "Poniedziałek"` — w JS zawsze używaj `getRowDateKey(row)`, nigdy surowego `row.data`:
```json
[
  {
    "data": "2026-12-13 14:17",
    "czy_weekend": true,
    "skompresowane": false,
    "swiaty": {
      "aldous": 312,
      "nerthus": 184,
      "luvia": null
    }
  }
]
```
* `null` oznacza brak odpowiedzi API w danej próbie (nie jest traktowane jako `0`).
* Wpisy starsze niż 30 dni mają pole `"skompresowane": true`, godzinę ustawioną na `"12:00"` i uśrednione wartości dobowe.

### `historia_przedzialow.json` / `historia_przedzialow_prywatne.json`
Tablica obiektów z rozbiciem na 7 przedziałów (`1-50`, `51-100`, `101-150`, `151-200`, `201-250`, `251-299`, `300+`) i 6 kodów profesji (`w` Wojownik, `p` Paladyn, `b` Tancerz Ostrzy, `h` Łowca, `t` Tropiciel, `m` Mag):
```json
[
  {
    "data": "2026-12-13 14:17",
    "czy_weekend": true,
    "swiaty": {
      "aldous": {
        "1-50": { "suma": 45, "w": 8, "p": 7, "b": 9, "h": 6, "t": 5, "m": 10 }
      }
    }
  }
]
```

### `profil_godzinowy.json`
Trwałe archiwum zaktualizowane przed kompresją 30-dniową, pozwalające obliczyć wielomiesięczne średnie dla każdej godziny (`0`–`23`):
```json
{
  "zaktualizowano": "2026-12-13 14:17",
  "dni_robocze": {
    "aldous": {
      "18": { "suma": 4210.0, "probki": 12 }
    }
  },
  "weekendy": {
    "aldous": {
      "18": { "suma": 5120.0, "probki": 10 }
    }
  }
}
```

### `meta_swiaty.json` (PLANOWANY — jeszcze nie generowany)
Docelowo generowany przez `config.py` (`eksportuj_meta_swiaty()`):
```json
{
  "zaktualizowano": "2026-12-13 14:17",
  "najnowszy_publiczny": "luvia",
  "swiaty": {
    "nerthus": {
      "typ": "fabularny",
      "zakres": "public",
      "etykieta": "Świat fabularny",
      "kolor_css": "world-rp"
    }
  }
}
```

---

## 5. Znane ograniczenia i ważne reguły dla AI

1. **Blokada IP GitHub Actions na forum gry:** Serwer `forum.margonem.pl` odrzuca połączenia z zakresów IP centrów danych Azure (`ConnectTimeoutError`). Z tego powodu `update_moby.yml` ma wyłączony harmonogram `schedule` — aktualizację `data/moby.json` należy uruchamiać lokalnie z polskiego IP (`python update_moby.py`) i wypychać commitem.
2. **Lokalne uruchamianie dashboardu:** Otwarcie `index.html` przez `file://` blokuje `fetch()` dla lokalnych plików JSON (CORS). Do podglądu lokalnego należy używać `python -m http.server 8000`.
3. **Klucze w `localStorage` przeglądarki:**
   * `margoworlds_collapsed_brackets` — tablica zwiniętych przedziałów w tabeli.
   * `margoworlds_watchlist` — tablica nicków obserwowanych graczy (zachowuje oryginalną wielkość liter z API).
   * `margoworlds_trend_range` — wybrany zakres wykresu głównego (`7d` / `30d` / `all`).
4. **Nie modyfikować schematów historycznych w sposób wstecznie niekompatybilny:** Starsze wpisy w `historia_populacji*.json` mogą nie mieć klucza `"skompresowane"` — w `app.js` wykrywa się je również po sufiksie `" 12:00"`.

---

## 6. Co planujemy (Roadmap funkcji)

1. **Filtr zakresu czasu i porównywarka światów na wykresie głównym:**
   * Przełącznik zakresu nad wykresem `Populacja w czasie` (`Ostatnie 7 dni` / `Ostatnie 30 dni` / `Wszystko`), niezbędny przy zbieraniu 23 próbek na dobę.
   * Tryb porównania pozwalający nałożyć 2–3 wybrane światy na jednym wykresie liniowym (np. *Zorza* vs *Aldous* vs *Nerthus*) z osobnymi kolorami linii i legendą.
2. **Pełny rozkład wszystkich 6 profesji w tabeli przedziałów:**
   * Wykorzystanie pełnych danych z `historia_przedzialow*.json` (`w, p, b, h, t, m`) do renderowania w każdym wierszu poziomego paska udziału procentowego wszystkich 6 profesji wraz ze szczegółowym rozbiciem po najechaniu/kliknięciu.
3. **Kalkulator „Kiedy najluźniej na danego moba”:**
   * Moduł łączący `data/moby.json` z `historia_przedzialow*.json`: po wybraniu świata oraz konkretnego Herosa, Kolosa lub Tytana aplikacja wyznacza przedział poziomowy moba i wskazuje godziny oraz typ dnia (dzień roboczy / weekend), w których w tym przedziale jest statystycznie najmniej graczy.
4. **Powiadomienia Webhook na Discorda (GitHub Actions):**
   * Integracja z `DISCORD_WEBHOOK_URL` (przechowywanym w GitHub Secrets) w `collector.py` — wysyłanie alertów w przypadku wykrycia nowego oficjalnego świata w API lub gwałtownego skoku populacji na obserwowanym świecie (np. event/najazd).
5. **Eksport i import Watchlisty (synchronizacja PC ↔ telefon):**
   * Lekki modal lub pasek kopiowania/wklejania kodu JSON/Base64 z listą obserwowanych graczy, pozwalający przenieść `margoworlds_watchlist` między urządzeniami bez konieczności zakładania konta i backendu.

---

## 7. Plan wdrożenia (Etapy krok po kroku)

### Etap 1: Rozbudowa wykresu głównego i tabeli profesji (Frontend) — ✅ ZROBIONE
* **Pliki do modyfikacji:** `index.html`, `style.css`, `app.js`.
* **Zakres prac:**
  1. Dodać przełącznik zakresu czasu (`7d`, `30d`, `all`) filtrujący `mergedPop` przed przekazaniem do `renderTrendChart()`.
  2. Rozszerzyć stan `chartWorld` o opcjonalną listę `compareWorlds` (maks. 3 światy) i dodać wieloliniowy dataset w `Chart.js`.
  3. Zastąpić tekstową kolumnę `Dominująca profesja` w `renderBracketsTable()` komponentem wizualnym (pasek segmentowy 6 profesji w kolorach `--prof-w`..`--prof-m` + tooltip z dokładnymi wartościami procentowymi).
* **Kryterium ukończenia:** Płynne przełączanie zakresu 7/30 dni, czytelne nakładanie się do 3 linii na wykresie głównym i widoczny udział wszystkich 6 profesji w każdym przedziale (również na ekranach mobilnych).

### Etap 2: Kalkulator „Kiedy najluźniej na moba” i synchronizacja Watchlisty — ✅ ZROBIONE
* **Pliki do modyfikacji:** `index.html`, `style.css`, `app.js`.
* **Zakres prac:**
  1. Dodać panel/sekcję wyboru moba z `state.moby` (pogrupowaną na *Elity II*, *Herosi*, *Kolosi*, *Tytani*).
  2. Napisać funkcję agregującą średnie obłożenie godzinowe (`00:00–23:00`) z `historia_przedzialow*.json` dla przedziału poziomowego odpowiadającego wybranemu mobowi i wybranemu światu.
  3. Dodać w pasku `watchlist-bar` przyciski **Eksportuj** (kopiowanie listy nicków do schowka) oraz **Importuj** (wklejenie i scalenie nicków z `localStorage`).
* **Kryterium ukończenia:** Wybór dowolnego moba wyświetla Top 3 najcichsze godziny w dni robocze i weekendy; lista obserwowanych przenosi się jednym wklejeniem między komputerem a telefonem.

### Etap 3: Alerty Discord Webhook i detekcja zmian w świecie gry (Backend / CI) — ✅ ZROBIONE
* **Pliki do modyfikacji:** `collector.py`, `config.py`, `.github/workflows/scrape.yml`.
* **Zakres prac:**
  1. Przekazać zmienną środowiskową `DISCORD_WEBHOOK_URL: ${{ secrets.DISCORD_WEBHOOK_URL }}` w kroku `collector.py` w `scrape.yml`.
  2. Dodać w `collector.py` opcjonalną funkcję `wyslij_powiadomienie_discord()` (działającą bezpiecznie tylko wtedy, gdy sekret jest ustawiony), wykrywającą anomalie populacji (np. przekroczenie progu lub wzrost >50% względem średniej z ostatnich próbek).
* **Kryterium ukończenia:** Brak błędów w GitHub Actions przy pustym sekrecie oraz poprawne wysyłanie sformatowanego komunikatu Embed na Discorda po podaniu adresu Webhooka.
