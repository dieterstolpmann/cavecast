# CAVEcast

**Custom Audio & Video Experience** – ein schlichter Podcast- und Videocast-Player als Web-App.

https://dieterstolpmann.github.io/cavecast/

- Suche nach Name oder Thema, mit Sprachfilter (mehrere Sprachen zugleich; Apple Podcasts und fyyd.de), dazu „Passend zu meinen Podcasts“ und „Ähnliche“ (Empfehlungen von fyyd.de)
- Morgenroutine: die neuesten Folgen ausgewählter Podcasts nacheinander
- Aufräumen je Podcast mit eigenen Regeln (nur die neuesten, Ungehörte der letzten Tage, alles Ungehörte), Archiv, Wischen auf einer Folge (Archiv, Löschen, zurückholen) mit Rückgängig
- Große Wiedergabeseite mit Shownotes, einstellbaren Sprungweiten, Tempo je Podcast, Favoriten, Lesezeichen, Schlaf-Timer und „Weiterhören“
- Abos als Kacheln oder kompakt (mit Schnellauswahl für Voreinstellung, Morgenroutine, automatisch laden, Sortierung und Tempo), Reihenfolge per Halten und Schieben
- Sicherung als Datei (Abos, Routine, Hörstände, Favoriten, Lesezeichen, Einstellungen; ohne Zugangsdaten des Vermittlers)
- Abos per Feed-Adresse oder OPML-Datei
- Wiedergabe auf Google-Cast-Geräten
- Herunterladen; bei Anbietern, die das im Browser nicht erlauben, über einen eigenen Vermittler (Cloudflare Workers, die App führt durch die Einrichtung)
- Deutsch und Englisch, Daten nur auf dem Gerät

## Android-App

[CAVEcast.apk herunterladen](https://github.com/dieterstolpmann/cavecast/releases/latest/download/CAVEcast.apk) (ab Android 8). Eigener Speicher, unabhängig vom Browser; Cast mit eigenem Lautstärkeregler; Wiedergabe auch bei ausgeschaltetem Bildschirm. Die App zeigt die Web-App, Neues kommt also ohne neue APK an; beim ersten Start braucht sie Internet, danach startet sie auch ohne Netz. Daten aus der Web-App kommen über den Geräte-Abgleich: aufgehobenen Link auf der Startseite der App einfügen. Neue Versionen meldet die App selbst (höchstens eine Abfrage am Tag bei GitHub); installiert werden sie wie beim ersten Mal, die Daten bleiben erhalten.

Entwicklungsversion (0.11.8).

## English

A simple podcast and videocast player as a web app: morning routine, per-podcast archive rules, OPML import, Google Cast, downloads (optionally through your own Cloudflare Worker), per-podcast cleanup rules, show notes, favorites, bookmarks, sleep timer, backup to a file, German and English, all data stays on your device. An Android app (APK) is available under Releases. Development version (0.11.8).

## Lizenz / License

MIT
