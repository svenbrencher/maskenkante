# Maskenkante

Ein Photoshop-Bedienfeld (UXP-Plugin), das Ebenenmasken **gezielt innerhalb einer Auswahl** verfeinert. Harte Kanten wie Haut oder Kleidung werden sauber, Haardetails bleiben erhalten.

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
Erstellt mit Claude Code, 
[MIT](LICENSE) © Sven Brencher

## Screenshot, Version 1.5.8
<img width="374" height="1229" alt="Maskenkante" src="https://github.com/user-attachments/assets/44b7071c-1880-4703-ab14-51bbca8e080b" />
