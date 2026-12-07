# MargoWorlds — Monitor i Analizator Zaludnienia Światów Margonem

Narzędzie napisane w Pythonie do monitorowania aktywności graczy na **21 publicznych serwerach (światach)** gry MMORPG **Margonem**. Projekt łączy automatyczne zbieranie szeregów czasowych w chmurze (GitHub Actions) z lokalnym panelem konsolowym (CLI) umożliwiającym sprawdzanie rozkładu poziomów online na żywo.

---

## Główne funkcje
* **Podgląd na żywo (21 światów naraz):** Równoległe pobieranie aktualnej liczby zalogowanych graczy dla wszystkich serwerów publicznych w ~1 sekundę.
* **Analiza rozkładu poziomów online:** Po wybraniu konkretnego świata program zlicza dokładną liczbę postaci na każdym poziomie doświadczenia (pomaga ocenić konkurencję na expowiskach oraz przy Elitach II / Herosach).
* **Automatyczne zbieranie historii (CI/CD):** Harmonogram GitHub Actions co 2 godziny rejestruje zaludnienie wszystkich światów w czasie polskim (`Europe/Warsaw`) wraz z metadanymi dnia tygodnia i weekendów, budując bazę do analiz i prognoz ruchu.
* **Odporność na błędy sieciowe:** Mechanizm ponawiania prób (`retry`) oraz zapisywanie `null` zamiast `0` w razie niedostępności API chroni dane historyczne przed przekłamaniem statystyk.
* **Gotowość pod analizę AI (`AI_CONTEXT.md`):** Repozytorium zawiera dedykowany plik kontekstowy z opisem schematów JSON oraz specyfiki serwerów Margonem, ułatwiający analizę danych przy użyciu modeli językowych (LLM).

---

## Struktura projektu

```text
MargoWorlds/
├── .github/
│   └── workflows/
│       └── scrape.yml          # Automatyczne zbieranie danych co 2h przez GitHub Actions
├── data/
│   ├── historia_populacji.json # Baza historyczna zaludnienia serwerów (szereg czasowy)
│   └── rozklad_poziomow.json   # Ostatni sprawdzony rozkład poziomów online
├── .gitignore                  # Wykluczenie lokalnego środowiska wirtualnego (venv)
├── AI_CONTEXT.md               # Specyfikacja danych i kontekst domenowy dla modeli AI
├── check_world.py              # Moduł sprawdzania rozkładu poziomów na wybranym świecie
├── collector.py                # Skrypt pobierający statystyki populacji do historii
├── main.py                     # Główny panel konsolowy (CLI) spinający wszystkie funkcje
└── requirements.txt            # Wymagane biblioteki (requests, tzdata)
```

---

## Instalacja i uruchomienie lokalne

1. **Sklonuj repozytorium:**
   ```bash
   git clone https://github.com/DawidJanowicz/MargoWorlds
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

---

## Światy prywatne (Informacja dla graczy)
Domyślnie projekt obsługuje wyłącznie **21 oficjalnych światów publicznych** (oficjalne wsparcie dla światów prywatnych jest planowane w przyszłych aktualizacjach).

Jeśli grasz na **świecie prywatnym** i chcesz monitorować jego zaludnienie oraz rozkład poziomów lokalnie u siebie, możesz w prosty sposób dodać go samodzielnie:
1. Otwórz pliki `collector.py` oraz `check_world.py`.
2. Znajdź listę `SWIATY` na górze obu plików i dopisz nazwę swojego świata prywatnego małymi literami (np. `"nazwa_swiata"`), o ile jego statystyki są udostępniane pod publicznym adresem `[https://staticinfo.margonem.pl/online/nazwa_swiata.json](https://staticinfo.margonem.pl/online/nazwa_swiata.json)`.

---

## Analiza danych z wykorzystaniem AI (LLM)
Jeśli chcesz przeanalizować zgromadzone pliki z folderu `data/` przy użyciu narzędzi takich jak ChatGPT, Claude czy Gemini (np. aby wyznaczyć godziny szczytu lub porównać aktywność w weekendy), dołącz do swojego zapytania zawartość pliku **`AI_CONTEXT.md`**. Zawiera on dokładny opis pól JSON, zasady obsługi wartości `null` oraz podział serwerów (np. rozróżnienie światów PvP od zwykłych).

---

## Zastrzeżenia prawne i etyczne
Narzędzie korzysta wyłącznie z oficjalnych, publicznie dostępnych plików statystyk udostępnianych przez twórców gry Margonem (`staticinfo.margonem.pl`), stosuje bezpieczne opóźnienia między zapytaniami i w żaden sposób nie ingeruje w klienta gry.