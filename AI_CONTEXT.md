# AI_CONTEXT.md - Dokumentacja techniczna projektu MargoWorlds

## 1. Cel projektu
`MargoWorlds` to aplikacja CLI w Pythonie do monitorowania serwerów gry MMORPG Margonem na żywo oraz gromadzenia danych historycznych (populacja, przedziały poziomowe, profesje) przy użyciu GitHub Actions.

## 2. Architektura i pliki
- `config.py`:
  - Przechowuje mapę 21 oficjalnych światów (`BAZOWE_SWIATY_INFO` z typami `zwykly`, `pvp`, `bez_pvp`), listę 11 zweryfikowanych aktywnych światów prywatnych (`DOMYSLNE_PRYWATNE`) oraz 51 kandydatów do skanowania (`KANDYDACI_PRYWATNE`).
  - Łączy `DOMYSLNE_PRYWATNE` z lokalnym plikiem `data/swiaty_prywatne.json` (ignorowanym w `.gitignore`).
  - Udostępnia współdzieloną sesję HTTP (`_SESJA = requests.Session()`) z mechanizmem retry i backoffem (`pobierz_surowy_online`), auto-skaner światów prywatnych (`skanuj_i_zapisz_prywatne_swiaty`) oraz wspólny selektor zakresu (`wybierz_zakres_swiatow` w kolejności: `1. Wszystkie`, `2. Publiczne`, `3. Prywatne`).
- `collector.py`:
  - Pobiera równolegle dane dla wszystkich światów (`max_workers=3` + sekwencyjna dogrywka dla nieudanych zapytań).
  - Zapisuje dane osobno dla światów publicznych i prywatnych do 4 plików JSON w folderze `data/`.
  - Znaczniki czasu generowane są w strefie `Europe/Warsaw` (`%Y-%m-%d %H:%M`), wraz z flagą `czy_weekend` (`bool`).
- `check_world.py`:
  - Interaktywny moduł analizy przedziałów poziomowych na żywo dla pojedynczego świata (rozkład profesji) lub porównania wszystkich światów w wybranym zakresie (`opcja 99`).
- `main.py`:
  - Główna pętla CLI oparta na bibliotece `rich` (opcje 1-6 + 0 wyjście).
- `.github/workflows/scrape.yml`:
  - Cykliczny workflow uruchamiający `python collector.py` i commitujący zaktualizowane pliki w `data/`.

## 3. Źródło danych i struktura JSON
- Endpoint API gry: `https://staticinfo.margonem.pl/online/{swiat}.json`
- Format odpowiedzi z API gry (lista obiektów postaci):
  - `a`: account ID (str)
  - `c`: character ID (str - identyfikator postaci, nie klanu)
  - `n`: nick postaci (str)
  - `p`: kod profesji (`w`, `p`, `b`, `h`, `t`, `m`)
  - `l`: poziom postaci (int lub str)
  - `r`: ranga (int)
- Pliki wyjściowe w `data/`:
  - `historia_populacji.json` oraz `historia_populacji_prywatne.json`: lista obiektów `{"data": "YYYY-MM-DD HH:MM", "czy_weekend": bool, "swiaty": {"nazwa": int | null}}`.
  - `historia_przedzialow.json` oraz `historia_przedzialow_prywatne.json`: lista obiektów `{"data": "YYYY-MM-DD HH:MM", "czy_weekend": bool, "swiaty": {"nazwa": {"1-50": {"suma": int, "w": int, ...}, ...}}}`.

## 4. Ważne ustalenia i ograniczenia
- Publiczne API `staticinfo.margonem.pl/online/*.json` nie zawiera informacji o klanach postaci.
- Serwer `staticinfo.margonem.pl` nakłada limity przy zbyt dużej liczbie jednoczesnych zapytań. W całym projekcie używamy wspólnego `requests.Session()`, limitu `max_workers=3` w `ThreadPoolExecutor` oraz automatycznego ponawiania zapytań.
- W razie braku odpowiedzi z API danego serwera zapisywana jest wartość `null` zamiast `0`, aby nie zaniżać średnich w analizach historycznych.
- Na systemie Windows biblioteka `zoneinfo` wymaga pakietu `tzdata` zainstalowanego w środowisku wirtualnym (`venv`).

## 5. Stan projektu (wersja 1.4) i kolejne możliwe kroki
- Zaimplementowano: status na żywo z filtrami zakresu (`Wszystkie / Publiczne / Prywatne`), sprawdzanie przedziałów poziomowych i profesji, rozdzielony zapis historii dla światów publicznych i prywatnych, auto-skaner światów prywatnych oraz dokumentację (`README.md`, `AI_CONTEXT.md`).
- Planowane kierunki rozwoju:
  1. Wyświetlanie listy konkretnych graczy online (nick, poziom, profesja) w wybranym przedziale w `check_world.py`.
  2. Analiza godzin szczytu oraz porównanie dni roboczych vs weekendów na podstawie zebranych plików historii populacji.
  3. Statyczny dashboard webowy na GitHub Pages (`index.html`, `style.css`, `app.js` + `Chart.js`) wizualizujący dane z plików JSON w `data/`.