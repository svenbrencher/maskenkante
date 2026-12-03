# Maskenkante – Photoshop-Bedienfeld

Mit diesem Bedienfeld korrigierst du eine Ebenenmaske **nur innerhalb einer Auswahl**: glätten, Kontrast geben, Kante verschieben. Haardetails außerhalb der Auswahl bleiben unverändert.

## Plugin installieren

Am einfachsten über die `.ccx`-Datei aus den [Releases auf GitHub](https://github.com/svenbrencher/maskenkante/releases/latest): doppelklicken, Hinweis bestätigen, Photoshop neu starten.

## Plugin laden (Entwicklermodus)

1. Photoshop → **Einstellungen → Plug-ins** → „Entwicklermodus aktivieren“ anhaken und Photoshop neu starten.
2. Das **UXP Developer Tool** aus der Creative-Cloud-App installieren (unter „Alle Apps“, Bereich „Entwicklung“) und starten.
3. Im UXP Developer Tool auf **Add Plugin** klicken und die Datei `Maskenkante/manifest.json` auswählen.
4. In der Zeile des Plugins **••• → Load** wählen. Das Bedienfeld findest du in Photoshop unter **Plug-ins → Maskenkante**.

Für eine dauerhafte Installation ohne Developer Tool: Im UXP Developer Tool über **••• → Package** eine `.ccx`-Datei erzeugen und diese per Doppelklick installieren.

## Bedienung

1. Ebene mit Ebenenmaske aktivieren.
2. Den Bereich auswählen, der korrigiert werden soll (z. B. Schulter, Kleidung), etwa mit dem Lasso. Die Haare bleiben außerhalb der Auswahl. Ohne Auswahl wird die gesamte Maske bearbeitet.
3. Regler bewegen, die Vorschau aktualisiert sich live. Bei sehr großen Bereichen siehst du beim Ziehen eine Entwurfs-Vorschau. Sobald du den Regler kurz stillhältst oder loslässt, kommt die volle Qualität.
   - **Glätten (0–10 Px):** Begradigt die Kontur und rundet sie ab. Zacken und kleine Ausfransungen verschwinden, die Kante bleibt leicht weich.
   - **Weichzeichnen (0–10 Px):** Optional eine leichte Weichzeichnung der Kante.
   - **Kontrast (0–100 %):** Macht weiche Kantenbereiche härter.
   - **Kante verschieben (−10 bis +10 Px):** Negative Werte schieben die Kante nach innen, positive nach außen.
   - **Übergang (0–10 Px):** Legt fest, wie weich die Korrektur zum Auswahlrand hin ausläuft. Der Übergang bleibt innerhalb der Auswahl.
4. **Anwenden** übernimmt die Korrektur. **Verwerfen** stellt die Maske wieder her. Danach stehen die Regler wieder auf den Standardwerten und das Vorgaben-Menü auf „Vorgabe wählen“.
5. Danach den nächsten Bereich auswählen und von vorn beginnen. Wenn du eine neue Auswahl machst, ohne vorher auf „Anwenden“ zu klicken, bleibt die vorherige Korrektur einfach erhalten.

### Harte Kanten automatisch auswählen

Statt mit dem Lasso kannst du die Auswahl auch automatisch erstellen lassen:

1. Ebene mit Maske aktivieren und **Harte Kanten auswählen** klicken.
2. Das Plugin wählt einen Streifen entlang aller Maskenkanten aus, die hart sein sollten, also Haut, Kleidung und Gegenstände. Bereiche mit Haaren oder feinen halbtransparenten Strukturen werden ausgelassen, ebenso ihre direkte Umgebung.
3. Mit **Toleranz** steuerst du, wie streng das passiert:
   - Höhere Werte erfassen mehr Kanten.
   - Niedrigere Werte halten mehr Abstand zu Haaren.
   - Solange die erkannte Auswahl aktiv ist, wird sie bei jeder Änderung der Toleranz neu berechnet, auch während einer laufenden Korrektur.
4. Bei Bedarf mit dem Lasso nachbessern: mit Umschalt ergänzen, mit Alt abziehen. Danach die Regler wie gewohnt benutzen.

**Auswahl speichern** legt die aktuelle Auswahl als Kanal „Maskenkante Auswahl“ ab (ein vorhandener Kanal dieses Namens wird ersetzt). **Auswahl laden** holt sie später zurück, zum Beispiel nach dem Nachbessern mit dem Lasso oder für einen zweiten Durchgang. Der Papierkorb daneben löscht den Kanal wieder (rückgängig machen geht über das Protokoll).

Die Erkennung arbeitet bei großen Bildern auf einer verkleinerten Kopie der Maske (höchstens 1600 Pixel Kantenlänge) und ist deshalb schnell.

### Kantenfarbe bereinigen

Gegen Hintergrundfarbe, die an Kanten und in Haaren durchschimmert. Das funktioniert wie das Malen von Hand mit einem Pinsel im Modus „Farbe“ und reduziertem Fluss, nur automatisch:

1. Ebene mit Maske aktivieren und **Kantenfarbe-Ebene erstellen** klicken. Das geht auch, indem du einfach einen der beiden Regler bewegst.
2. Über der Ebene entsteht eine neue Ebene **„Kantenfarbe – …“** in der Füllmethode **Farbe**, als Schnittmaske und mit der Ebene **verbunden** (beim Verschieben bewegen sich beide mit). Sie enthält die Farben aus dem sicheren Inneren des Motivs, nach außen bis in die Kante fortgesetzt. Weil nur Farbton und Sättigung wirken, bleiben Helligkeit und Zeichnung der Kante erhalten.
3. Die beiden Regler:
   - **Kantenbreite** legt fest, wie weit die Korrektur von der Kante ins Motiv hineinreicht. Haare und halbtransparente Bereiche werden immer voll erfasst.
   - **Deckkraft** ist die Deckkraft der Ebene.
4. Hast du danach die Maske verändert, klickst du **Kantenfarbe aktualisieren**. Dann wird die Ebene an die neue Kante angepasst.

Die Ebene bleibt eine ganz normale Ebene. Du kannst sie ausblenden, mit einer Maske versehen, mit dem Pinsel nachbearbeiten oder löschen. Das Plugin funktioniert nur in RGB-Dokumenten. Smartobjekte bitte vorher rastern.

### Aufklappbare Bereiche

Das Bedienfeld ist in drei Bereiche gegliedert: **Harte Kanten auswählen**, **Kante korrigieren** und **Kantenfarbe bereinigen**. Ein Klick auf die Überschrift klappt einen Bereich auf oder zu. Der Zustand bleibt gespeichert.

### Bedienung der Regler

- Alle Regler laufen in 0,1er-Schritten.
- In die Zahlenfelder kannst du Werte direkt eintippen, mit Komma oder Punkt. Mit Enter bestätigen.
- In einem Zahlenfeld ändern ↑/↓ den Wert um 0,1, mit Umschalt um 1. Beim Kontrast sind es 1 % bzw. 10 %.
- Die Tab-Taste springt nur zwischen den Zahlenfeldern.
- Ein Doppelklick auf Regler oder Beschriftung setzt den Wert zurück.
- Wenn du mit der Maus auf einem Regler verweilst, erscheint ein Tooltip.

### Original anzeigen

Die Checkbox **Original anzeigen** zeigt die Maske ohne Korrektur, damit du vorher und nachher vergleichen kannst. Sobald du einen Regler bewegst, wird sie automatisch ausgeschaltet.

### Hochwertige Vorschau

Normalerweise rechnet das Plugin bei großen Bereichen während des Ziehens in reduzierter Auflösung, damit die Regler flüssig laufen. Hältst du einen Regler kurz still oder lässt ihn los, wird in voller Qualität nachgerechnet.

Mit der Checkbox **Hochwertige Vorschau** wird immer in voller Auflösung gerechnet. Die Darstellung ist dann auch beim Ziehen exakt, reagiert bei großen Bereichen aber langsamer. Die Einstellung bleibt gespeichert.

### Vorgaben

Oben im Bedienfeld kannst du Reglereinstellungen als Vorgaben sichern.

- **Menü:** Wählt eine Vorgabe aus und lädt ihre Werte. „Standardwerte“ setzt alle Regler zurück.
- **+** speichert die aktuellen Werte unter einem Namen. Gibst du den Namen einer vorhandenen Vorgabe ein, wird sie überschrieben.
- **✎** benennt die gewählte Vorgabe um.
- **−** löscht die gewählte Vorgabe, nach einer Rückfrage.

Die Vorgaben werden im Plugin selbst gespeichert und bleiben über Neustarts von Photoshop erhalten.

### Maske/Bild umschalten

- Über den Button oben im Bedienfeld.
- Mit der **Taste N**, solange das Bedienfeld den Fokus hat, also nachdem du hineingeklickt hast und kein Zahlenfeld aktiv ist.

Photoshop erlaubt keine eigenen Tastaturbefehle für Plugin-Befehle. Deshalb gibt es dafür keinen Menüeintrag.

## Gut zu wissen

- Das Plugin rechnet die Maske selbst und schreibt nur den Bereich rund um die Auswahl zurück. Es entstehen keine Hilfskanäle mehr.
- Pro Korrektur entsteht im Protokoll nur ein Schritt („Maskenkorrektur“), jede neue Vorschau ersetzt ihn.
- Bitte während einer laufenden Korrektur nicht von Hand in diesen Maskenbereich malen. Erst „Anwenden“, dann pinseln, sonst überschreibt die nächste Vorschau deine Pinselstriche.
- 32-Bit-Dokumente werden nicht unterstützt.
