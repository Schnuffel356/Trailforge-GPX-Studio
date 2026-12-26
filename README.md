# Trailforge GPX Studio

GPX-Editor 5.3 für Windows x64, macOS und den Browser. GPX-Dateien werden lokal verarbeitet. Für Straßen- und Geländekarte lädt die App OpenStreetMap-Daten über den terrestris-WMS. Die topografische Karte nutzt TopPlusOpen vom BKG.

[Windows x64 herunterladen](https://github.com/Schnuffel356/Trailforge-GPX-Studio/releases/latest/download/Trailforge-GPX-Studio.exe) · [Alle Versionen](https://github.com/Schnuffel356/Trailforge-GPX-Studio/releases)

## Sprache und Design · Language and theme

**Deutsch** · Mit **EN** wechselst du zu Englisch. Mond und Sonne schalten zwischen dunklem und hellem Design um. Unter **Einstellungen → Darstellung** kannst du auch dem Systemdesign folgen. Die Auswahl bleibt auf dem Gerät gespeichert.

**English** · Click **EN** in the toolbar or open **Einstellungen → Darstellung → Sprache → English**. Use the moon or sun for dark or light mode. To follow your device, select **Settings → Appearance → Theme → System**. Preferences are saved locally. Imported track names and GPX data remain unchanged.

## Windows-App starten

`Trailforge-GPX-Studio.exe` unter Windows 10 oder 11 (x64) öffnen. Die Anwendung benötigt die [Microsoft Edge WebView2 Evergreen Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Die Karten benötigen Internet. Der Editor und die Projektverwaltung laufen lokal.

Der lokale Ordner `%LOCALAPPDATA%\Trailforge GPX Studio` enthält die Editor-Datei, Lizenzhinweise und das WebView2-Profil mit den gespeicherten Projekten. Zum Übertragen aus der Mac-App unter **Projektverwaltung → Sicherung exportieren** eine Projektdatei speichern und unter Windows mit **Sicherung öffnen** laden.

## Windows-EXE bauen

Mit Node.js 24, npm und Go ab 1.24.5 im Projektordner ausführen

```sh
npm ci
npm test
npm run build:windows
```

Die ausführbare Datei liegt unter `build/Trailforge-GPX-Studio.exe`. Der Build bettet den Editor, das Programmsymbol und die Lizenzhinweise ein. Der Windows-Code steht in `windows/`, die Build-Schritte in `scripts/windows.mjs`.

## GitHub

Der Workflow „Windows x64“ führt Tests und Build auf einem Windows-Runner aus und stellt die EXE als herunterladbares Artefakt bereit.

## Mehrere Tracks bearbeiten

Über den Kontrollkästchen links kannst du alle Tracks auswählen oder abwählen. „Auswahl optimieren“ zeigt die gemeinsame Vorschau für die markierten Tracks. Beim Anwenden wird jeder Track mit denselben Einstellungen einzeln optimiert. Einmal Rückgängig stellt die ganze Gruppe wieder her. „Alle Tracks löschen“ entfernt nach Bestätigung sämtliche Tracks und Routen im offenen Projekt. Einzelne Wegpunkte bleiben erhalten.

## Editor starten

Node.js 22.12 oder neuer und npm installieren. Im Terminal in den entpackten Projektordner wechseln und ausführen:

```sh
npm ci
npm run dev
```

Die von Vite angezeigte lokale Adresse im Browser öffnen. Unter `src/fixtures` liegen GPX-Dateien für einen ersten Import. Mit `npm test` laufen die automatisierten Tests. Mit `npm run build` entsteht die Website in `dist/`.

## Mac-App bauen

Auf einem Mac mit den Xcode Command Line Tools und einem macOS-SDK ab Version 13 im selben Projektordner ausführen:

```sh
npm ci
npm run build:mac
open "build/Trailforge GPX Studio.app"
```

Der Build kompiliert den App-Rahmen für Apple Silicon und Intel. Er integriert den Editor und signiert die App lokal für den Eigengebrauch. Das Mindestziel ist macOS 13.

## Wo ändere ich was?

| Bereich | Dateien |
| --- | --- |
| Track optimieren, Punkte setzen und entfernen | `src/optimize.ts`, `src/edit.ts` |
| Kartenanbieter, interaktive Karte, Punkte und Richtungspfeile | `src/mapLayers.ts`, `src/MapCanvas.tsx`, `src/TrackOverlay.ts` |
| GPX-Import und GPX-Export | `src/gpx.ts` |
| Statistik und Diagramme | `src/geo.ts`, `src/ChartPanel.tsx` |
| Oberfläche und Gestaltung | `src/App.tsx`, `src/styles.css` |
| Projektspeicher und Rückgängig-Funktion | `src/storage.ts`, `src/history.ts` |
| Mac-Fenster, Dateiauswahl und Speicherdialog | `macos/Trailforge.m`, `macos/bridge.js` |
| Tests und Testdaten | `src/*.test.ts`, `src/*.test.tsx`, `src/fixtures/` |

Der Mac-Build übernimmt seine HTML-Vorlage, sein Symbol und die Lizenzhinweise aus `macos/`. Die Versionsangaben und die Kennung der App stehen in `macos/Info.plist`.
