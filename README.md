# Monitor de vivienda DMV

Tablero estático en `docs/`. Se abre con `docs/index.html` o publicado con GitHub Pages.

```bash
pip install -r requirements.txt
python scripts/build_data.py   # regenera docs/data.js y docs/dmv_vivienda.xlsx
```

- Fuente principal: Realtor.com Economic Research (área metro CBSA 47900 y condados).
- Complementarias: Freddie Mac PMMS, Zillow ZHVI y CPI de FRED (si fallan se conserva el último dato y queda un aviso).
- Censo: ACS 2020-2024, tabla B03002, para la composición por código postal.
- Las jurisdicciones se editan en `COUNTIES`, en `scripts/build_data.py`.
- `.github/workflows/actualizar.yml` publica `docs/` en GitHub Pages con cada cambio y actualiza
  los datos los días 12 y 28 (GitHub solo ejecuta el horario desde la rama por defecto).
  Requiere *Settings → Pages → Source: GitHub Actions*.

`python scripts/build_zips.py` (después de `build_data.py`) genera el mapa por ZIP (`docs/mapa.html`) y la tabla de barrios.
