# MargoWorlds - Monitor i analizator zaludnienia światów Margonem

Narzędzie napisane w Pythonie do sprawdzania aktywności graczy na serwerach gry Margonem. Program łączy automatyczne zbieranie danych w tle przez GitHub Actions z lokalnym panelem konsolowym (CLI), w którym można sprawdzać stan serwerów, przedziały poziomowe, rozkład profesji, listę postaci online oraz dopasowanych przeciwników na żywo.

## Główne funkcje

- **Podgląd na żywo z filtrowaniem zakresu:** Jednoczesne sprawdzanie liczby zalogowanych graczy dla wszystkich serwerów naraz albo z podziałem na **Wszystkie / Publiczne (21) / Prywatne (11 domyślnych + własne)**.
- **Analiza przedziałów poziomowych, profesji i przeciwników:** Po podaniu zakresu poziomów (np. `80-93`) program zlicza postacie online w tym przedziale wraz z podziałem na profesje dla jednego świata lub porównuje wszystkie serwery z wybranego zakresu. Dodatkowo wyświetla dopasowane z lokalnej bazy kategorie przeciwników (**Elity II**, **Herosi**, **Kolosi**, **Tytani**) oraz pozwala wyświetlić pełną listę postaci online w przedziale (nick, poziom, profesja).
- **Lokalna baza przeciwników (`update_moby.py`):** Wbudowana opcja w menu głównym (opcja **7**) pobiera i parsuje posty Ekipy Garmory z oficjalnych wątków na forum Margonem, zapisując aktualne listy Elit II, Herosów, Kolosów i Tytanów do `data/moby.json`.
- **Obsługa światów prywatnych:** Wbudowane menu pozwala dopisywać własne światy prywatne (z automatycznym testem dostępności API) oraz skanować listę znanych serwerów prywatnych.
- **Automatyczne zbieranie historii:** Harmonogram GitHub Actions co 2 godziny zapisuje stan zaludnienia oraz rozkład przedziałów i profesji w czasie polskim (`Europe/Warsaw`), osobno dla światów publicznych i prywatnych.
- **Stabilne pobieranie danych:** Wspólna sesja HTTP (`requests.Session`), ograniczenie jednoczesnych zapytań oraz automatyczne ponawianie prób chronią statystyki przed losowymi błędami połączenia i zapisują `null` zamiast `0`, gdy API danego świata nie odpowiada.
- **Gotowość pod analizę danych (`AI_CONTEXT.md`):** Repozytorium zawiera plik z opisem struktury JSON oraz podziałem światów, który ułatwia wrzucenie zebranych danych do zewnętrznego narzędzia analitycznego lub modelu językowego.

## Struktura projektu

```text
MargoWorlds/
├── .github/
│   └── workflows/
│       └── scrape.yml                        # Automatyczne zbieranie danych co 2h przez GitHub Actions
├── data/
│   ├── historia_populacji.json               # Historia zaludnienia 21 światów publicznych
│   ├── historia_przedzialow.json             # Historia przedziałów i profesji (światy publiczne)
│   ├── historia_populacji_prywatne.json      # Historia zaludnienia światów prywatnych
│   ├── historia_przedzialow_prywatne.json    # Historia przedziałów i profesji (światy prywatne)
│   ├── moby.json                             # Lokalna baza Elit II, Herosów, Kolosów i Tytanów z forum
│   └── swiaty_prywatne.json                  # Lokalna lista własnych światów prywatnych (w .gitignore)
├── .gitignore                                # Wykluczenie venv oraz lokalnych ustawień prywatnych
├── AI_CONTEXT.md                             # Opis schematów JSON i kontekst techniczny projektu
├── check_world.py                            # Analiza przedziałów, profesji, listy graczy i mobów z data/moby.json
├── collector.py                              # Skrypt zapisujący migawki danych do plików w folderze data/
├── config.py                                 # Lista światów, obsługa sesji HTTP i skaner światów prywatnych
├── main.py                                   # Główny panel konsolowy (CLI) oparty na bibliotece rich
├── requirements.txt                          # Wymagane biblioteki (requests, rich, tzdata, beautifulsoup4)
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

## Światy prywatne

Projekt domyślnie obsługuje **21 oficjalnych światów publicznych** oraz **11 zweryfikowanych światów prywatnych**, których statystyki są publicznie wystawiane przez API gry.

Jeśli grasz na innym świecie prywatnym i chcesz dodać go lokalnie u siebie:
1. Uruchom `python main.py` i wybierz opcję **6 (Zarządzaj światami prywatnymi)**.
2. Wybierz dodanie nowego świata i wpisz jego nazwę małymi literami. Program sam sprawdzi, czy endpoint `https://staticinfo.margonem.pl/online/nazwa_swiata.json` odpowiada poprawną listą graczy, a następnie zapisze go w lokalnym pliku `data/swiaty_prywatne.json` (ignorowanym przez Gita).
3. Możesz też użyć wbudowanego skanera w tym samym menu, aby automatycznie przeszukać listę znanych światów prywatnych.

## Analiza danych z wykorzystaniem AI

Jeśli chcesz przeanalizować zgromadzone pliki z folderu `data/` przy użyciu ChatGPT, Claude czy Gemini (np. aby wyznaczyć godziny szczytu, porównać weekendy z dniami roboczymi albo sprawdzić aktywność na konkretnych przedziałach), dołącz do zapytania plik **`AI_CONTEXT.md`**. Zawiera on opis pól JSON, zasady obsługi wartości `null` oraz podział serwerów (PvP, zwykłe, bez PvP i prywatne).

## Zastrzeżenia prawne i etyczne

Narzędzie korzysta wyłącznie z oficjalnych, publicznie dostępnych plików statystyk udostępnianych przez twórców gry Margonem (`staticinfo.margonem.pl`) oraz publicznych wątków informacyjnych na forum gry, stosuje bezpieczne limity zapytań i w żaden sposób nie ingeruje w klienta gry.
