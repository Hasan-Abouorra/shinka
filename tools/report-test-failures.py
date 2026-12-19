#!/usr/bin/env python3
"""Zeigt gescheiterte JUnit-Tests und die letzten Maven-Fehler als Hinweise am CI-Lauf.

Die Protokolle der CI sind aus der Arbeitsumgebung nicht erreichbar, Hinweise schon (über die API).
Aufruf: python3 tools/report-test-failures.py <maven-protokoll>
"""
import glob
import sys
import xml.etree.ElementTree as ET


def escape(text: str) -> str:
    return text.replace('%', '%25').replace('\r', '%0D').replace('\n', '%0A')


shown = 0
for path in sorted(glob.glob('apps/api/*/target/surefire-reports/TEST-*.xml')):
    for case in ET.parse(path).getroot().iter('testcase'):
        for kind in ('failure', 'error'):
            node = case.find(kind)
            if node is not None and shown < 8:
                message = (node.get('message') or '') + '\n' + (node.text or '')[:1500]
                print(f"::error title=Test gescheitert::{escape(case.get('classname', '') + '.' + case.get('name', '') + ': ' + message)}")
                shown += 1

if len(sys.argv) > 1:
    try:
        with open(sys.argv[1], encoding='utf8', errors='replace') as log:
            errors = [line.rstrip() for line in log if line.startswith('[ERROR]')]
        if errors:
            print(f"::error title=Maven::{escape(chr(10).join(errors[:40]))}")
    except FileNotFoundError:
        pass
