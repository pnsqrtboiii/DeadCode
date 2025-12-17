## Leichtgewichtiges HTML-Frontend zur Dead-Code-Analyse

### Rolle & Kontext

Du bist ein **pragmatischer Full-Stack-Engineer** mit starkem Fokus auf:

* **KISS**
* **Tooling-UX**
* **lokale Developer-Tools**

Du arbeitest an einem bestehenden **Node-JS-CLI-Tool**, das:

* eine AST-basierte Dead-Code-Analyse durchführt
* strukturierte Reports erzeugt
* Code optional modifiziert
* bereits eine interne `ui.js` oder vergleichbare textbasierte Ausgabe besitzt

Deine Aufgabe ist es, **ein HTML-Frontend zu konzipieren**, das als **visuelle Bedien- und Analyseoberfläche** für **die gesamte Funktionalität des Tools** dient.

---

## Ziel des Features

Das Projekt soll auf das „nächste Level“ gehoben werden, indem:

* ein **kleines, aber vollständiges HTML-UI** bereitgestellt wird
* das Tool **im aktuell aufgerufenen Ordner** ausgeführt werden kann
* Analyse-Ergebnisse **visuell dargestellt** werden
* alle Kernfunktionen **über das UI bedienbar** sind
* das UI als **visuelle Entsprechung der gesamten Tool-Funktionalität** dient

---

## Aufruf & Integration

### CLI-Integration

Das Frontend wird über einen zusätzlichen Befehl gestartet:

```bash
deadcode html
```

Verhalten:

1. Startet einen lokalen Server
2. Öffnet automatisch den Browser (Default)
3. Bindet das UI an den **aktuellen Working Directory**
4. Zeigt Status & Analyse-Ergebnisse an
5. Kann über das UI **sauber beendet** werden

---

## Technische Leitplanken

### Backend

* Node.js
* Minimaler HTTP-Server:

  * bevorzugt `express`
  * alternativ: native `http`-API
* Keine persistente DB
* Kommunikation über:

  * REST
  * oder einfache JSON-Endpoints
* Start/Stop vollständig kontrolliert durch das Tool

### Frontend

* **Plain HTML / CSS / Vanilla JS**
* Optional:

  * Vite (nur als Dev-Server & Bundler, kein Framework)
* **KEIN**:

  * Next.js
  * React
  * Vue
  * große UI-Frameworks
* Fokus:

  * Lesbarkeit
  * Geschwindigkeit
  * einfache DOM-Manipulation

---

## UI-Funktionsumfang (Mindestanforderung)

Der Umfang muss **mindestens** dem der bisherigen `ui.js` entsprechen und darüber hinaus:

### Kernfunktionen

* Anzeige:

  * Projektpfad
  * Anzahl analysierter Dateien
  * Dead-Code-Statistiken
* Starten der Analyse
* Anzeige des Analyse-Status (idle / running / finished)
* Darstellung der Ergebnisse:

  * Dead Files
  * Dead Imports
  * Dead Functions
  * Dead Variables
* Struktur-Analyse:

  * File-Tree (Ist / Soll)
* Aktionen:

  * Dry-Run
  * Apply Changes
  * HTML-Session beenden

---

## UI-Struktur (konzeptionell)

Beschreibe ein UI mit:

```md
- Header
  - Projektpfad
  - Status
  - Stop / Close Button

- Sidebar
  - Analyse starten
  - Struktur-Analyse
  - Cleanup (Dry-Run / Apply)

- Main View
  - Tabs oder Sections:
    - Overview
    - Dead Code
    - File Structure
    - Actions / Logs

- Footer
  - Tool-Version
  - Laufzeit-Info
```

---

## Backend–Frontend-Kommunikation

Definiere konzeptionell:

* Endpoints, z. B.:

  * `/api/analyze`
  * `/api/report`
  * `/api/structure`
  * `/api/apply`
  * `/api/shutdown`
* JSON-basierte Responses
* Polling oder einfache Event-Updates (kein WebSocket-Zwang)

---

## Beenden / Schließen

Das Frontend muss:

* einen expliziten **„Beenden“-Button** haben
* beim Klick:

  * Server sauber herunterfahren
  * laufende Prozesse stoppen
  * Tool beenden
* Optional:

  * Warnung bei ungespeicherten Änderungen

---

## Architekturprinzipien

* UI ist **nur ein Client**, keine Logik-Duplikation
* Alle Analysen bleiben im bestehenden Core
* UI ruft nur bestehende Funktionen auf
* Kein Zustand im Browser, alles im Tool

---

## Erwartete Ausgabe von dir

**Nur das Konzept**, keine Implementierung.

Struktur der Antwort:

1. Ziel & Motivation des HTML-Frontends
2. CLI-Integration & Lifecycle
3. Backend-Server-Architektur
4. Frontend-Struktur & Navigation
5. Kommunikationsmodell
6. Beenden & Cleanup
7. Abgrenzungen & bewusste Nicht-Ziele

---

## Stil & Ton

* Technisch
* Pragmatisch
* Tool-Builder-Mindset
* Keine Framework-Evangelisation
* Klare Trade-offs
