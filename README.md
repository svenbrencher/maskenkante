# Maskenkante

Ein Photoshop-Bedienfeld (UXP-Plugin), das Ebenenmasken **gezielt innerhalb einer Auswahl** verfeinert. Harte Kanten wie Haut oder Kleidung werden sauber, Haardetails bleiben erhalten.

## Wofür ist das Bedienfeld Maskenkante gedacht und wie ist es entstanden
Ich nutze den Arbeitsbereich zum **Auswählen und Maskieren** täglich, aber es gibt ein Problem: Die Motivauswahl oder das Objektauswahlwerkzeug maskiert Haare oder Fell bereits sehr gut. Allerdings ist es oft notwendig Harte Kantenbereiche, wie Haut oder Kleidung zu glätten. Auswählen und Maskieren glättet dabei die Haardetails gleich mit, sodass ich in einem zweiten Durchgang die Maskierung der Haardetails wiederherstellen muss. Das Bedienfeld Maskenkante erlaubt es mir die Glättung auf vorher ausgewählte Bereiche anzuwenden, sodass die Haardetails erhalten bleiben. 

Beim Bedienfeld Maskenkante handelt es sich um mein erstes Vibecoding-Projekt, das ich ohne KI (in diesem Fall Claude Code) niemals umgesetzt hätte. Dieser Hinweis dient gleichzeitig als Warnung: Ich habe das Bedienfeld am Mac in Photoshop 2027 getestet und es macht genau das, was ich mir gewünscht habe. Den Code habe ich nie angeschaut! Jede Verwendung, Änderung oder Weitergabe geschieht auf eigenes Risiko. Ich übernehme keine Gewährleistung.

## Funktionen

- **Harte Kanten auswählen:** Erkennt automatisch die Maskenkanten, die hart sein sollten, und lässt Haare aus. Auswahl als Kanal speichern, laden und löschen.
- **Kante korrigieren:** Glätten, Weichzeichnen, Kontrast, Kante verschieben und Übergang, mit Live-Vorschau. Ohne Auswahl wirkt die Korrektur auf die ganze Maske.
- **Kantenfarbe bereinigen:** Entfernt durchschimmernde Hintergrundfarbe an der Kante. Das Plugin legt dafür eine Ebene in der Füllmethode Farbe an, als Schnittmaske und mit der Ebene verbunden.
- Umschalten zwischen Masken- und Bildansicht (Taste **N**), „Original anzeigen“, Vorgaben speichern.

## Voraussetzungen

Adobe Photoshop 2023 (24.0) oder neuer, entwickelt und getestet mit Photoshop 28.0. Dokumente mit 8 oder 16 Bit pro Kanal. „Kantenfarbe bereinigen“ funktioniert nur in RGB.

## Installation

1. Unter [Releases](https://github.com/svenbrencher/maskenkante/releases/latest) die Datei `maskenkante-….ccx` herunterladen.
2. Die Datei doppelklicken. Die Creative-Cloud-App installiert das Plugin. Den Hinweis, dass das Plugin nicht aus dem Adobe Marketplace stammt, bestätigen.
3. Photoshop neu starten. Das Bedienfeld findest du unter **Plug-ins → Maskenkante**.

Deinstallieren lässt es sich in der Creative-Cloud-App unter **Stock & Marketplace → Plug-ins**.

**Fehlercode -2 beim Doppelklick (Mac)?** Die Creative Cloud darf die Datei dann nicht lesen, weil macOS die Ordner „Downloads“, „Dokumente“ und „Schreibtisch“ schützt. Lösung: die `.ccx` in den Ordner **Für alle Benutzer** verschieben (im Finder: Gehe zu → Ordner → `/Users/Shared`) und dort doppelklicken. Dauerhaft lösen: unter **Systemeinstellungen → Datenschutz & Sicherheit → Festplattenvollzugriff** mit **+** den „Adobe Desktop Service“ hinzufügen (`/Library/Application Support/Adobe/Adobe Desktop Common/ADS/Adobe Desktop Service.app`, im Auswahlfenster mit Cmd+Umschalt+G hinspringen) und den Mac neu starten. Danach klappt der Doppelklick auch aus „Downloads“.

### Entwicklerversion laden

Wer am Code arbeiten möchte:

1. Repository herunterladen (**Code → Download ZIP**) und entpacken.
2. In Photoshop unter **Einstellungen → Plug-ins** den Entwicklermodus aktivieren und Photoshop neu starten.
3. Das **UXP Developer Tool** aus der Creative-Cloud-App installieren und starten.
4. **Add Plugin** wählen, die Datei `Maskenkante/manifest.json` auswählen und das Plugin mit **••• → Load** laden.

Die ausführliche Anleitung steht in [Maskenkante/README.md](Maskenkante/README.md).

## Aufbau

| Pfad | Inhalt |
|---|---|
| `Maskenkante/` | Das Plugin: Manifest, Oberfläche (`index.html`), Photoshop-Anbindung (`main.js`), Rechenlogik (`maskmath.js`) |
| `tests/` | Node-Tests der Rechenlogik, z. B. `node tests/maskmath-test.js` |

## Lizenz
Erstellt mit Claude Code. 
[MIT](LICENSE) © Sven Brencher

## Screenshot, Version 1.5.8
<img width="374" height="1229" alt="Maskenkante" src="https://github.com/user-attachments/assets/44b7071c-1880-4703-ab14-51bbca8e080b" />
