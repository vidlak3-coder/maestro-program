# Maestro – generátor jídelníčků (online verze)

Tady je jen **program** (kód). Žádná data restaurace – ta jsou ve složce `data` vedle programu (na OneDrive u majitele). Složka `data` je v `.gitignore`, takže se na GitHub nenahraje.

## Jak to funguje
- Program běží v prohlížeči (Chrome nebo Edge na počítači).
- Při prvním otevření se vybere datová složka (`data`). Prohlížeč si ji pamatuje; po restartu občas zeptá na povolení.
- Ve složce jsou dva soubory:
  - `historie.json` – historie jídelníčků 2017+,
  - `maestro-data.json` – uložené jídelníčky, oblíbená/smazaná/sloučená jídla, nastavení (zapisuje se automaticky při každé změně),
  - `jidelnicky\` – hotové jídelníčky (JSON) k případnému načtení.

## Struktura
- `index.html` – úvodní stránka (dnešek a zítřek, objednání, zkratky), `nastaveni.html` – ruční zálohy, Meníčka.cz, datová složka
- `jidelnicky/` – generátor jídelníčků a tisk
- `denni-menu/` – denní menu
- `obedy/` – objednávky a rozvoz obědů (Firebase, vlastní service worker)
- `spolecne/` – sdílený kód (`boot.js`, `kod.js`, `tisk.js`)
- `spolecne/menu.css` – společné horní menu všech stránek a levé menu v nastavení
- `spolecne/slouceni.js` – spojení změn ze dvou zařízení; na stránce musí být načtené před `boot.js`
- `spolecne/menicka.js` – odesílání na Meníčka.cz, 10 dní dopředu z finálního jídelníčku
- `spolecne/objednat.js` – upozornění na úvodní stránce (a v aplikaci oznámení), co je potřeba předem objednat; hlídaná jídla jsou v souboru nahoře
- `spolecne/verze.js` – číslo verze a datum nahrání vpravo nahoře na úvodní stránce; obojí se zjistí samo, nic se nepřepisuje ručně
- `data/` – data (mimo git)

## Zveřejnění přes GitHub Pages
Repozitář → Settings → Pages → větev `main`, složka `/ (root)`. Pozor: GitHub Pages jsou veřejné, ale v repozitáři nejsou žádná data jídelníčků (složka `data` se nenahrává).
