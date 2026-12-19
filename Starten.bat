@echo off
rem Startet die App auf diesem PC. Dieses Fenster offen lassen; schliessen beendet den kleinen Server.
cd /d "%~dp0"
start "" http://localhost:8090
python -m http.server 8090 --bind 127.0.0.1
