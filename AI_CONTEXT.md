# Kontekst dla modeli językowych (AI / LLM) — Projekt MargoWorlds

Ten dokument stanowi specyfikację techniczną oraz przewodnik domenowy dla plików danych zgromadzonych w repozytorium **MargoWorlds**. Jeśli analizujesz załączone pliki JSON, stosuj się do poniższych definicji i reguł, aby uniknąć błędów interpretacyjnych.

---

## 1. Krótkie wprowadzenie: Czym jest gra Margonem?
**Margonem** to polska przeglądarkowa gra MMORPG w rzucie izometrycznym (2D), osadzona w świecie fantasy. 
* **Rozgrywka:** Polega na rozwijaniu postaci (zdobywaniu poziomów doświadczenia — od 1. do 300.+), eksploracji map, wykonywaniu zadań fabularnych oraz pokonywaniu potworów.
* **Rywalizacja o zasoby (kluczowe dla analizy danych):** W Margonem najważniejsze przedmioty zdobywa się z rzadkich przeciwników pojawiających się na konkretnych mapach w określonych odstępach czasu (**Elity II**, **Herosi**, **Tytani**). Ponieważ przeciwnicy ci są przypisani do konkretnych przedziałów poziomowych, **liczba graczy online oraz rozkład ich poziomów bezpośrednio przekładają się na konkurencję na expowiskach i przy bossach**.

---

## 2. Pochodzenie i częstotliwość danych
* **Źródło:** Oficjalne, publiczne statystyki serwerów udostępniane przez twórców gry (`https://staticinfo.margonem.pl/online/{swiat}.json`).
* **Zakres:** 21 publicznych światów gry (z wyłączeniem światów prywatnych/zamkniętych).
* **Częstotliwość pomiarów historycznych:** Co 2 godziny (zbierane automatycznie przez GitHub Actions), z możliwymi kilkuminutowymi odchyleniami wynikającymi z kolejkowania zadań na serwerach GitHuba.
* **Strefa czasowa:** Czas lokalny w Polsce (`Europe/Warsaw` — automatycznie uwzględniający czas zimowy CET i letni CEST).

---

## 3. Opis plików JSON i schematów danych

### A. `data/historia_populacji.json`
Szereg czasowy rejestrujący całkowitą liczbę postaci zalogowanych na każdym z 21 światów w kolejnych punktach czasu.

**Struktura pojedynczego rekordu:**
```json
{
  "data": "YYYY-MM-DD",
  "godzina": "HH:MM",
  "dzien_tygodnia": "Poniedziałek | Wtorek | Środa | Czwartek | Piątek | Sobota | Niedziela",
  "czy_weekend": true,
  "swiaty": {
    "aether": 91,
    "aldous": 56,
    "berufs": null
  }
}
```

**Zasady interpretacji:**
* **`swiaty.<nazwa_swiata>` (`int`):** Dokładna liczba postaci zalogowanych na danym świecie w chwili pobrania próbki.
* **`swiaty.<nazwa_swiata>` (`null`):** Oznacza **błąd sieciowy / timeout API** podczas pobierania danych dla tego konkretnego świata (po 3 próbach). **KRYTYCZNE:** Wartość `null` NIE oznacza zera graczy! Przed obliczaniem średnich, median, sum czy trendów wartości `null` muszą zostać odfiltrowane (traktowane jako `NaN`), a nie zamieniane na `0`.
* **`czy_weekend` (`bool`):** Wartość `true` dla soboty i niedzieli (dni o wyraźnie wyższej aktywności graczy).

---

### B. `data/rozklad_poziomow.json`
Migawka (snapshot) generowana ręcznie przez użytkownika na żądanie, przedstawiająca rozkład poziomów postaci aktualnie zalogowanych na wybranych światach.

**Struktura:**
```json
{
  "classic": {
    "300": 14,
    "285": 3,
    "140": 2
  }
}
```

**Zasady interpretacji:**
* Klucze wewnątrz obiektu świata to **poziomy postaci** (posortowane malejąco), a wartości to **liczba zalogowanych graczy** posiadających dokładnie ten poziom.
* Dane dla poszczególnych światów w tym pliku mogły zostać zapisane w różnych momentach czasu (w zależności od tego, kiedy użytkownik sprawdził dany serwer).

---

## 4. Kontekst domenowy światów (Zwykłe vs Specjalistyczne)
Porównując populację światów, model AI musi brać pod uwagę ich typ rozgrywki oraz historię, ponieważ surowa liczba graczy oznacza zupełnie inną dynamikę na różnych typach serwerów:

### A. Światy specjalistyczne (PvP — oznaczone czerwoną ikoną w grze)
* **Serwery:** `berufs`, `brutal`, `perkun`
* **Charakterystyka:** Światy o zaostrzonych zasadach walki między graczami (PvP). Walka jest dozwolona na większości lokacji, a przegrana wiąże się z ryzykiem utraty przedmiotów lub złota.
* **Znaczenie w analizie:** Światy te z natury przyciągają znacznie mniejszą, bardziej niszową społeczność (zazwyczaj **20–90 graczy online**). Niska populacja na tych serwerach jest ich stałą cechą konstrukcyjną, a nie oznaką „wymierania” serwera. Nie należy ich porównywać w skali 1:1 ze światami zwykłymi.

### B. Najnowszy / najpopularniejszy świat zwykły (`luvia`)
* **Serwer:** `luvia`
* **Charakterystyka:** Najbardziej zaludniony świat publiczny, skupiający ogromną część aktywnej społeczności (często **500–1000+ graczy online** jednocześnie — wielokrotnie więcej niż jakikolwiek inny serwer).
* **Znaczenie w analizie:** Przy obliczaniu średniego zaludnienia wszystkich światów Margonem należy podawać statystyki **zarówno z uwzględnieniem Luvii, jak i z jej wyłączeniem**, ponieważ pojedynczo mocno zawyża ona średnią globalną.

### C. Światy zwykłe o ugruntowanej ekonomii i wysokich poziomach
* **Serwery:** `classic`, `gordion`, `katahha`, `majuna`, `tarhuna`, `telawel`, `zemyna`, `zorza`
* **Charakterystyka:** Stabilne serwery o standardowych zasadach (PvP tylko na wyznaczonych arenach i mapach czerwonych), ze średnią populacją rzędu **80–200+ osób w godzinach szczytu**. Duży odsetek graczy posiada tu wysokie poziomy (200–300+) i konkuruje głównie o wysokopoziomowe Elity II oraz Tytanów.

### D. Pozostałe światy zwykłe (kameralne)
* **Serwery:** `aether`, `aldous`, `fobos`, `gefion`, `hutena`, `jaruna`, `lelwani`, `nomada`, `tempest`
* **Charakterystyka:** Światy o standardowych zasadach rozgrywki, ale mniejszym zagęszczeniu graczy (zazwyczaj **50–120 osób online**). Oferują spokojniejszą rozgrywkę i mniejszą konkurencję na mapach niż serwery z grupy B i C.

---

## 5. Wzorce czasowe i wytyczne do analizy dla AI
Analizując dane z `historia_populacji.json`, uwzględnij typową sezonowość gier MMORPG:
1. **Godziny szczytu (*Peak hours*):** Największy ruch przypada codziennie na godziny **18:00–22:00** czasu polskiego oraz w **weekendy (`czy_weekend: true`)** od godzin południowych aż do późnego wieczora.
2. **Godziny niskiego ruchu (*Off-peak hours*):** Między **02:00 a 10:00** liczba graczy spada do minimum (głównie gracze nocni i osoby pilnujące odradzania się rzadkich potworów).
3. **Wykrywanie eventów:** Nagły, jednoczesny wzrost liczby graczy o 30–100% na wszystkich 21 światach w tym samym czasie wskazuje na trwające w grze wydarzenie specjalne (event sezonowy, bonusy do doświadczenia lub licytacje).
4. **Rekomendacje dla użytkownika:** 
   * Jeśli użytkownik szuka **spokojnego świata z wolnymi expowiskami i bezpieczną rozgrywką**, AI powinno rekomendować kameralne światy zwykłe (grupa D), odrzucając światy PvP (grupa A) mimo ich niższej populacji.
   * Jeśli użytkownik szuka **aktywnego handlu, grup na wyprawy i żywego rynku**, AI powinno wskazać `luvia` lub najpopularniejsze serwery z grupy C.