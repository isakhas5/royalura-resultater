# Royalura Resultater – Prototyp (2024–2026)

En rendyrket, søkbar og mobilvennlig prototyp for jaktprøveresultatene på **Royalura.com**, med ekte resultater fra samtlige prøver i **2024, 2025 og 2026** (høyfjell vinter, høyfjell høst, skog og lavland).

Kenneldelen er holdt helt utenfor – fokuset er utelukkende på resultatportalen, automatisk statistikk og enklere arbeidsflyt for mottak og publisering.

## Hva prototypen demonstrerer

- **Lynraskt søk på tvers av år (2024–2026):** Søk på hund, reg.nr, far/mor, prøve, rase eller premiegrad – med både klassisk *Prøvevisning* og flat *Tabellvisning*.
- **Klikkbare hunde- og avlsprofiler:** Klikk på en hvilken som helst hund (eller far/mor) for å se hele merittlisten på tvers av 2024–2026 samt alle premierte avkom i perioden.
- **Automatisk prøvestatistikk og CSV-eksport:** Erstatter manuell opptelling til `Statistikk.htm` og årlige rase-PDF-er.
- **Enklere innsending med autofyll:** Skjema for arrangører/deltakere som slår opp mot hele hunderegisteret på `reg.nr` eller navn og validerer formatet i sanntid.
- **Redaktørverktøy (Admin & import):** Godkjenningskø, råtekst-/e-postimportør med automatisk påfylling av manglende foreldre, samt oversikt over reelle datakvalitetsfunn i eksisterende HTML-filer.

## Oppdatere data fra Royalura.com

Resultatdataene i `data/results.json` er hentet og strukturert direkte fra Royalura.com sine offentlige resultatlister. For å hente ferske oppdateringer:

```bash
rm -rf .cache_html
python3 scripts/sync_royalura.py
```

## Lokal forhåndsvisning

```bash
python3 -m http.server 8080
```

Åpne deretter `http://localhost:8080` i nettleseren.

## Publisering på GitHub Pages

Repoet inkluderer `.github/workflows/pages.yml`. Når repoet ligger på GitHub:
1. Gå til **Settings → Pages**.
2. Velg **Source: GitHub Actions**.
3. Ved hver push til `main` publiseres siden automatisk.
