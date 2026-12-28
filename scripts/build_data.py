"""Descarga datos públicos y genera docs/data.js y docs/dmv_vivienda.xlsx."""
import io, json, subprocess, urllib.request
from datetime import date
import pandas as pd
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

RDC = "https://econdata.s3-us-west-2.amazonaws.com/Reports/Core/RDC_Inventory_Core_Metrics_{}_History.csv"
PMMS = "https://www.freddiemac.com/pmms/docs/PMMS_history.csv"
ZHVI = ("https://files.zillowstatic.com/research/public_csvs/zhvi/"
        "County_zhvi_uc_sfrcondo_tier_0.33_0.67_sm_sa_month.csv")
START = 201901
METRO = "47900"
# FIPS -> nombre corto. Editar aquí para cambiar la definición de DMV.
COUNTIES = {
    11001: "Washington DC", 24031: "Montgomery, MD", 24033: "Prince George's, MD",
 51013: "Arlington, VA",
    51510: "Alexandria, VA", 51059: "Fairfax County, VA", 51600: "Fairfax City, VA",
    51610: "Falls Church, VA", 51107: "Loudoun, VA", 51153: "Prince William, VA",
    51683: "Manassas, VA", 51685: "Manassas Park, VA",
}
METRICS = {  # clave: (columna, etiqueta, formato)
    "price": ("median_listing_price", "Precio de lista mediano", "usd"),
    "ppsf": ("median_listing_price_per_square_foot", "Precio por pie cuadrado", "usd"),
    "active": ("active_listing_count", "Listados activos", "int"),
    "new": ("new_listing_count", "Listados nuevos", "int"),
    "pending": ("pending_listing_count", "Ventas pendientes", "int"),
    "dom": ("median_days_on_market", "Días en el mercado (mediana)", "days"),
    "cut": ("price_reduced_share", "Listados con rebaja de precio", "pct"),
}

def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "dmv-housing-dashboard"})
    with urllib.request.urlopen(req, timeout=600) as r:
        return io.BytesIO(r.read())

def series(df, months):
    df = df.drop_duplicates("month_date_yyyymm").set_index("month_date_yyyymm").reindex(months)
    out = {k: [None if pd.isna(v) else round(float(v), 4) for v in df[c]] for k, (c, _, _) in METRICS.items()}
    out["flag"] = [0 if pd.isna(v) else int(v) for v in df["quality_flag"]]
    return out

def previous():
    try:
        with open("docs/data.js") as f:
            return json.loads(f.read()[len("window.DMV="):-2])
    except (OSError, ValueError):
        return {}

def optional(name, key, fn, old, stale):
    try:
        return fn()
    except Exception as e:  # se conserva el último dato bueno y se deja constancia
        print(f"::warning::{name} no disponible, se conserva el dato anterior: {e}")
        if old.get(key):
            stale.append(name)
        return old.get(key)

def mortgage():
    d = pd.read_csv(fetch(PMMS), usecols=["date", "pmms30"])
    d["date"] = pd.to_datetime(d["date"], format="%m/%d/%Y")
    d["rate"] = pd.to_numeric(d["pmms30"], errors="coerce")
    d = d.dropna().query("date >= '2019-01-01'")
    return {"date": d["date"].dt.strftime("%Y-%m-%d").tolist(), "rate": d["rate"].round(2).tolist()}

def cpi():
    # FRED corta la conexión a urllib; con curl responde.
    url = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=CPIAUCNS"
    raw = subprocess.run(["curl", "-sSfL", "--max-time", "120", url], check=True, capture_output=True).stdout
    d = pd.read_csv(io.BytesIO(raw))
    d.columns = ["date", "v"]
    d["v"] = pd.to_numeric(d["v"], errors="coerce")
    d = d.dropna()[lambda x: x["date"] >= "2013-01-01"]
    return {m[:7]: round(float(v), 3) for m, v in zip(d["date"], d["v"])}

def zhvi():
    d = pd.read_csv(fetch(ZHVI))
    d = d.assign(fips=d["StateCodeFIPS"] * 1000 + d["MunicipalCodeFIPS"])
    cols = [c for c in d.columns if c[:2] == "20" and c >= "2019-01"]
    d = d[d["fips"].isin(COUNTIES)].set_index("fips")
    return {"month": [c[:7] for c in cols],
            "geo": {COUNTIES[f]: [None if pd.isna(v) else round(float(v)) for v in d.loc[f, cols]] for f in d.index}}

def build_excel(data, path):
    wb = Workbook()
    bold, head = Font(bold=True, color="FFFFFF"), PatternFill("solid", fgColor="1F4E79")
    res = wb.active; res.title = "Resumen"
    raw = wb.create_sheet("Datos")
    keys = list(METRICS)
    raw.append(["Zona", "Mes"] + [METRICS[k][1] for k in keys])
    for name, s in data["geo"].items():
        for i, m in enumerate(data["months"]):
            raw.append([name, m] + [s[k][i] for k in keys])
    n = raw.max_row
    res["A1"] = "Mercado de vivienda DMV: variaciones calculadas con fórmulas"
    res["A1"].font = Font(bold=True, size=14)
    res["A2"], res["B2"] = "Mes de análisis", data["months"][-1]
    res["A3"], res["B3"] = "Mes anterior", '=IF(RIGHT(B2,2)="01",(LEFT(B2,4)-1)&"-12",LEFT(B2,4)&"-"&TEXT(RIGHT(B2,2)-1,"00"))'
    res["A4"], res["B4"] = "Mismo mes, año anterior", '=(LEFT(B2,4)-1)&RIGHT(B2,3)'
    res["B2"].fill = PatternFill("solid", fgColor="FFF2CC")
    res["C2"] = "Celda editable (AAAA-MM). B3 y B4 se calculan solas."
    row = 6
    for j, k in enumerate(keys):
        col = chr(ord("C") + j); label, kind = METRICS[k][1], METRICS[k][2]
        res.cell(row, 1, label).font = Font(bold=True); row += 1
        for c, t in enumerate(["Zona", "Actual", "Mes anterior", "Año anterior", "Var. mensual",
                               "Var. interanual"], 1):
            x = res.cell(row, c, t); x.font = bold; x.fill = head
        row += 1
        for name in data["geo"]:
            res.cell(row, 1, name)
            for c, ref in ((2, "$B$2"), (3, "$B$3"), (4, "$B$4")):
                crit = f'Datos!$A$2:$A${n},$A{row},Datos!$B$2:$B${n},{ref}'
                v = res.cell(row, c, f'=IF(COUNTIFS({crit},Datos!${col}$2:${col}${n},"<>")=0,"",'
                                     f'SUMIFS(Datos!${col}$2:${col}${n},{crit}))')
                v.number_format = {"usd": "$#,##0", "int": "#,##0", "days": "0", "pct": "0.0%"}[kind]
            for c, base in ((5, "C"), (6, "D")):
                if kind == "pct":  # diferencia en puntos porcentuales
                    f = f'=IFERROR((B{row}-{base}{row})*100,"")'; fmt = '+0.0" pp";-0.0" pp"'
                else:
                    f = f'=IFERROR(B{row}/{base}{row}-1,"")'; fmt = "+0.0%;-0.0%"
                res.cell(row, c, f).number_format = fmt
            row += 1
        row += 1
    for ws, widths in ((res, [28, 16, 16, 16, 14, 16]), (raw, [30, 10] + [22] * len(keys))):
        for i, w in enumerate(widths):
            ws.column_dimensions[chr(65 + i)].width = w
    for x in raw[1]:
        x.font = bold; x.fill = head; x.alignment = Alignment(wrap_text=True)
    raw.freeze_panes = "C2"
    for r in raw.iter_rows(min_row=2):
        for k, c in zip(keys, r[2:]):
            c.number_format = {"usd": "$#,##0", "int": "#,##0", "days": "0", "pct": "0.0%"}[METRICS[k][2]]
    if data["mortgage"]:
        ws = wb.create_sheet("Tasas")
        ws.append(["Semana", "Tasa 30 años (%)", "Cambio semanal (pp)", "Cambio frente a 52 semanas (pp)"])
        for i, (d, r) in enumerate(zip(data["mortgage"]["date"], data["mortgage"]["rate"]), 2):
            ws.append([d, r, f"=B{i}-B{i-1}" if i > 2 else None, f"=B{i}-B{i-52}" if i > 53 else None])
            ws.cell(i, 3).number_format = ws.cell(i, 4).number_format = "+0.00;-0.00;0.00"
        for c, w in zip("ABCD", (12, 18, 22, 32)):
            ws.column_dimensions[c].width = w
        ws.freeze_panes = "B2"
    if data["zhvi"]:
        ws = wb.create_sheet("Zillow ZHVI")
        z = data["zhvi"]
        ws.append(["Zona", "Mes actual", "Valor actual", "Mes año anterior", "Valor año anterior", "Var. interanual"])
        for i, (name, v) in enumerate(z["geo"].items(), 2):
            ws.append([name, z["month"][-1], v[-1], z["month"][-13], v[-13], f'=IFERROR(C{i}/E{i}-1,"")'])
            ws.cell(i, 3).number_format = ws.cell(i, 5).number_format = "$#,##0"
            ws.cell(i, 6).number_format = "+0.0%;-0.0%"
        for c, w in zip("ABCDEF", (28, 12, 16, 18, 20, 16)):
            ws.column_dimensions[c].width = w
    if data["mortgage"]:
        last = data["months"][-1]
        rates = [r for d, r in zip(data["mortgage"]["date"], data["mortgage"]["rate"]) if d[:7] == last]
        ws = wb.create_sheet("Cuota", 1)
        ws["A1"] = "Cuota mensual estimada: capital e interés, 30 años. No incluye impuestos, seguro ni gastos."
        ws["A1"].font = Font(bold=True)
        ws["A2"], ws["B2"] = "Entrada (% del precio)", 0.20
        ws["A3"], ws["B3"] = f"Tasa a 30 años (%), promedio {last}", round(sum(rates) / len(rates), 3) if rates else data["mortgage"]["rate"][-1]
        ws["B2"].number_format = "0%"; ws["B3"].number_format = "0.00"
        ws["B2"].fill = ws["B3"].fill = PatternFill("solid", fgColor="FFF2CC")
        ws.append([]); ws.append(["Zona", f"Precio de lista {last}", "Préstamo", "Cuota mensual"])
        for c in ws[5]:
            c.font, c.fill = bold, head
        for i, (name, s) in enumerate(data["geo"].items(), 6):
            ws.append([name, s["price"][-1], f"=B{i}*(1-$B$2)", f"=-PMT($B$3/1200,360,C{i})"])
            for c in "BCD":
                ws[f"{c}{i}"].number_format = "$#,##0"
        for c, w in zip("ABCD", (40, 28, 16, 16)):
            ws.column_dimensions[c].width = w
    wb.save(path)

def main():
    m = pd.read_csv(fetch(RDC.format("Metro")), low_memory=False, dtype={"cbsa_code": str})
    c = pd.read_csv(fetch(RDC.format("County")), low_memory=False)
    for d in (m, c):
        d["month_date_yyyymm"] = pd.to_numeric(d["month_date_yyyymm"], errors="coerce")
    m = m[(m["cbsa_code"] == METRO) & (m["month_date_yyyymm"] >= START)]
    c["county_fips"] = pd.to_numeric(c["county_fips"], errors="coerce")
    c = c[c["county_fips"].isin(COUNTIES) & (c["month_date_yyyymm"] >= START)]
    months = sorted(int(x) for x in m["month_date_yyyymm"].unique())
    omitted = []
    geo = {"Área metro Washington": series(m, months)}
    for fips, name in COUNTIES.items():
        sub = c[c["county_fips"] == fips]
        s = series(sub, months) if len(sub) else None
        if s and s["price"][-1] is not None:  # sin dato en el último mes: se omite y se avisa
            geo[name] = s
        else:
            omitted.append(name)
    old, stale = previous(), []
    data = {"generated": date.today().isoformat(), "omitted": omitted, "months": [f"{x // 100}-{x % 100:02d}" for x in months], "geo": geo,
            "metrics": {k: {"label": v[1], "fmt": v[2]} for k, v in METRICS.items()},
            "mortgage": optional("tasa hipotecaria (Freddie Mac)", "mortgage", mortgage, old, stale),
            "zhvi": optional("valor de vivienda (Zillow)", "zhvi", zhvi, old, stale),
            "cpi": optional("inflación (CPI de FRED)", "cpi", cpi, old, stale)}
    data["stale"] = stale
    with open("docs/data.js", "w") as f:
        f.write("window.DMV=" + json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + ";\n")
    build_excel(data, "docs/dmv_vivienda.xlsx")
    print("meses:", data["months"][0], "a", data["months"][-1], "| zonas:", len(geo))

if __name__ == "__main__":
    main()
