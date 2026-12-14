# MargoWorlds - Monitor i analizator zaludnienia światów Margonem

Narzędzie napisane w Pythonie oraz webowy dashboard do sprawdzania aktywności graczy na serwerach gry Margonem. Projekt łączy automatyczne zbieranie danych w tle przez GitHub Actions, retencję archiwum (`compact_data.py`), publiczną stronę na GitHub Pages oraz lokalny panel konsolowy (CLI), w którym można sprawdzać stan serwerów, przedziały poziomowe, rozkład profesji, listę postaci online oraz dopasowanych przeciwników na żywo.

**Dashboard WWW:** [https://dawidjanowicz.github.io/MargoWorlds/](https://dawidjanowicz.github.io/MargoWorlds/)

## Główne funkcje

- **Dashboard WWW (GitHub Pages):** Interaktywny widok z filtrowaniem (`Wszystkie / Publiczne / Prywatne`), rozwijanym i sortowanym rankingiem światów z kolorystyką typów serwerów oraz oznaczeniem `Luvia*` dla najnowszego świata publicznego, wykresem populacji w czasie, rozkładem aktywności według godzin i dni roboczych/weekendów (z wyznaczaniem godziny szczytu i najcichszej godziny) oraz niezależnym wyborem świata dla tabeli przedziałów poziomowych i podglądu graczy online na żywo. Wykres populacji ma filtr **7 dni / 30 dni / Wszystko** i tryb **porównania do 3 światów**, tabela pokazuje **pasek udziału wszystkich 6 profesji**, a panel **„Kiedy najluźniej na moba?”** wskazuje najcichsze godziny w przedziale wybranego Herosa, Kolosa, Tytana lub Elity II. Listę obserwowanych graczy można **eksportować i importować kodem** między komputerem a telefonem.
- **Podgląd na żywo w CLI z filtrowaniem zakresu:** Jednoczesne sprawdzanie liczby zalogowanych graczy dla wszystkich serwerów naraz albo z podziałem na **Wszystkie / Publiczne (22) / Prywatne (11 domyślnych + własne)**.
- **Analiza przedziałów poziomowych, profesji i przeciwników:** Po podaniu zakresu poziomów (np. `80-93`) program zlicza postacie online w tym przedziale wraz z podziałem na profesje dla jednego świata lub porównuje wszystkie serwery z wybranego zakresu. Dodatkowo wyświetla dopasowane z lokalnej bazy kategorie przeciwników (**Elity II**, **Herosi**, **Kolosi**, **Tytani**) oraz pozwala wyświetlić pełną listę postaci online w przedziale (nick, poziom, profesja).
- **Lokalna baza przeciwników (`update_moby.py`):** Wbudowana opcja w menu głównym (opcja **7**) pobiera i parsuje posty Ekipy Garmory z oficjalnych wątków na forum Margonem, zapisując aktualne listy Elit II, Herosów, Kolosów i Tytanów do `data/moby.json`.
- **Obsługa światów prywatnych:** Wbudowane menu pozwala dopisywać własne światy prywatne (z automatycznym testem dostępności API) oraz skanować listę znanych serwerów prywatnych.
- **Automatyczne zbieranie i kompresja historii:** Harmonogram GitHub Actions co godzinę zapisuje stan zaludnienia oraz rozkład przedziałów i profesji w czasie polskim (`Europe/Warsaw`), osobno dla światów publicznych i prywatnych, a `compact_data.py` dba o utrzymanie rozsądnego rozmiaru plików JSON.
- **Stabilne pobieranie danych:** Wspólna sesja HTTP (`requests.Session`), ograniczenie jednoczesnych zapytań oraz automatyczne ponawianie prób chronią statystyki przed losowymi błędami połączenia i zapisują `null` zamiast `0`, gdy API danego świata nie odpowiada.
- **Alerty na Discorda (opcjonalne):** Po ustawieniu sekretu `DISCORD_WEBHOOK_URL` `collector.py` wysyła komunikat, gdy na świecie nagle przybywa graczy (event, najazd) albo gdy w pomiarach pojawia się nowy świat.
- **Gotowość pod analizę danych (`AI_CONTEXT.md`):** Repozytorium zawiera plik z opisem struktury JSON oraz podziałem światów, który ułatwia wrzucenie zebranych danych do zewnętrznego narzędzia analitycznego lub modelu językowego.

## Struktura projektu

```text
MargoWorlds/
├── .github/
│   └── workflows/
│       └── scrape.yml                        # Automatyczne zbieranie danych co 1h przez GitHub Actions
├── data/
│   ├── historia_populacji.json               # Historia zaludnienia światów publicznych
│   ├── historia_przedzialow.json             # Historia przedziałów i profesji (światy publiczne)
│   ├── historia_populacji_prywatne.json      # Historia zaludnienia światów prywatnych
│   ├── historia_przedzialow_prywatne.json    # Historia przedziałów i profesji (światy prywatne)
│   ├── moby.json                             # Lokalna baza Elit II, Herosów, Kolosów i Tytanów z forum
│   └── swiaty_prywatne.json                  # Lokalna lista własnych światów prywatnych (w .gitignore)
├── .gitignore                                # Wykluczenie venv oraz lokalnych ustawień prywatnych
├── AI_CONTEXT.md                             # Opis schematów JSON i kontekst techniczny projektu
├── README.md                                 # Dokumentacja projektu
├── app.js                                    # Logika dashboardu WWW, wykresy i obsługa tabeli
├── check_world.py                            # Analiza przedziałów, profesji, listy graczy i mobów z data/moby.json
├── collector.py                              # Skrypt zapisujący migawki danych do plików w folderze data/
├── compact_data.py                           # Kompresja i retencja starszych wpisów w plikach JSON
├── config.py                                 # Lista światów, obsługa sesji HTTP i skaner światów prywatnych
├── index.html                                # Struktura dashboardu WWW dla GitHub Pages
├── main.py                                   # Główny panel konsolowy (CLI) oparty na bibliotece rich
├── requirements.txt                          # Wymagane biblioteki (requests, rich, tzdata, beautifulsoup4)
├── style.css                                 # Style dashboardu WWW i układ responsywny
└── update_moby.py                            # Scraper oficjalnych wątków Ekipy Garmory aktualizujący data/moby.json
```

## Instalacja i uruchomienie lokalne

1. **Sklonuj repozytorium:**
   ```bash
   git clone [https://github.com/DawidJanowicz/MargoWorlds.git](https://github.com/DawidJanowicz/MargoWorlds.git)
   cd MargoWorlds
   ```

2. **Utwórz i aktywuj wirtualne środowisko (`venv`):**
   ```bash
   python -m venv venv
   # Windows:
   venv\Scripts\activate
   # Linux / macOS:
   source venv/bin/activate
   ```

3. **Zainstaluj wymagane zależności:**
   ```bash
   pip install -r requirements.txt
   ```

4. **Uruchom panel główny:**
   ```bash
   python main.py
   ```

5. **Opcjonalnie uruchom lokalny podgląd dashboardu WWW:**
   ```bash
   python -m http.server 8000
   ```
   Następnie otwórz w przeglądarce `http://localhost:8000`.

## Światy prywatne

Projekt domyślnie obsługuje **22 oficjalne światy publiczne** oraz **11 zweryfikowanych światów prywatnych**, których statystyki są publicznie wystawiane przez API gry.

Jeśli grasz na innym świecie prywatnym i chcesz dodać go lokalnie u siebie:
1. Uruchom `python main.py` i wybierz opcję **6 (Zarządzaj światami prywatnymi)**.
2. Wybierz dodanie nowego świata i wpisz jego nazwę małymi literami. Program sam sprawdzi, czy endpoint `https://staticinfo.margonem.pl/online/nazwa_swiata.json` odpowiada poprawną listą graczy, a następnie zapisze go w lokalnym pliku `data/swiaty_prywatne.json` (ignorowanym przez Gita).
3. Możesz też użyć wbudowanego skanera w tym samym menu, aby automatycznie przeszukać listę znanych światów prywatnych.

## Powiadomienia Discord (opcjonalne)

1. Na swoim serwerze Discord: **Ustawienia kanału → Integracje → Webhooki → Nowy webhook** i skopiuj jego adres URL.
2. W repozytorium na GitHubie: **Settings → Secrets and variables → Actions → New repository secret**, nazwa `DISCORD_WEBHOOK_URL`, wartość: skopiowany adres.
3. (Opcjonalnie) w zakładce **Variables** tej samej strony możesz zmienić progi:
   - `DISCORD_ALERT_PROG_PROC` — minimalny wzrost w % względem średniej z 6 ostatnich pomiarów (domyślnie `50`),
   - `DISCORD_ALERT_MIN_WZROST` — minimalny wzrost liczby graczy (domyślnie `50`),
   - `DISCORD_ALERT_SWIATY` — lista obserwowanych światów po przecinku, np. `aldous,nerthus,zorza` (domyślnie wszystkie).
4. Test lokalny: `set DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/...` (Windows cmd) lub `export ...` (Linux/macOS), potem `python collector.py --test-discord`.

Bez ustawionego sekretu workflow działa jak dotąd — alerty są po prostu wyłączone. Alert o skoku wysyłany jest tylko raz, na początku wzrostu, a nie co godzinę, dopóki trwa event. Światy, na których średnio gra mniej niż 20 osób, są pomijane.

## Analiza danych z wykorzystaniem AI

Jeśli chcesz przeanalizować zgromadzone pliki z folderu `data/` przy użyciu ChatGPT, Claude czy Gemini (np. aby wyznaczyć godziny szczytu, porównać weekendy z dniami roboczymi albo sprawdzić aktywność na konkretnych przedziałach), dołącz do zapytania plik **`AI_CONTEXT.md`**. Zawiera on opis pól JSON, zasady obsługi wartości `null`, informacje o retencji danych oraz podział serwerów.

## Zastrzeżenia prawne i etyczne

Narzędzie korzysta wyłącznie z oficjalnych, publicznie dostępnych plików statystyk udostępnianych przez twórców gry Margonem (`staticinfo.margonem.pl`) oraz publicznych wątków informacyjnych na forum gry, stosuje bezpieczne limity zapytań i w żaden sposób nie ingeruje w klienta gry.