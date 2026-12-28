"""Datos por código postal (ZIP) y barrio: genera docs/zips.js y docs/barrios.js y añade hojas al Excel."""
import json, urllib.request
import pandas as pd
from openpyxl import load_workbook
from openpyxl.styles import Font, PatternFill
from build_data import COUNTIES, START, fetch

ZIP_RDC = "https://econdata.s3-us-west-2.amazonaws.com/Reports/Core/RDC_Inventory_Core_Metrics_Zip_History.csv"
Z = "https://files.zillowstatic.com/research/public_csvs/zhvi/{}_zhvi_uc_sfrcondo_tier_0.33_0.67_sm_sa_month.csv"
GEO = "https://raw.githubusercontent.com/OpenDataDE/State-zip-code-GeoJSON/master/{}_zip_codes_geo.min.json"
STATES = ["dc_district_of_columbia", "md_maryland", "va_virginia"]
METRICS = {
    "price": ("median_listing_price", "Precio de lista mediano", "usd"),
    "zhvi": (None, "Valor típico (Zillow ZHVI)", "usd"),
    "ppsf": ("median_listing_price_per_square_foot", "Precio por pie cuadrado", "usd"),
    "active": ("active_listing_count", "Stock: listados activos", "int"),
    "new": ("new_listing_count", "Listados nuevos", "int"),
    "pending": ("pending_listing_count", "Ventas pendientes", "int"),
    "dom": ("median_days_on_market", "Días en el mercado", "int"),
    "cut": ("price_reduced_share", "Listados con rebaja", "pct"),
    "sqft": ("median_square_feet", "Superficie mediana (pies²)", "int"),
}

def county_names():
    """(estado, nombre de condado en Zillow) -> FIPS; los archivos ZIP y barrio no traen el código."""
    d = pd.read_csv(fetch(Z.format("County")), usecols=["RegionName", "State", "StateCodeFIPS", "MunicipalCodeFIPS"])
    return {(r.State, r.RegionName): r.StateCodeFIPS * 1000 + r.MunicipalCodeFIPS for r in d.itertuples()}

def with_fips(df, names):
    df = df.assign(fips=[names.get(k) for k in zip(df["State"], df["CountyName"])])
    return df[df["fips"].isin(COUNTIES)]

def clean(v, nd=4):
    return None if pd.isna(v) else round(float(v), nd)

def simplify(pts, tol=0.0004):
    """Douglas-Peucker iterativo sobre una lista de [lon, lat]."""
    keep = {0, len(pts) - 1}
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        (x1, y1), (x2, y2) = pts[a][:2], pts[b][:2]
        dx, dy = x2 - x1, y2 - y1
        norm = (dx * dx + dy * dy) ** 0.5
        best, at = 0, None
        for i in range(a + 1, b):
            x, y = pts[i][:2]
            d = abs(dy * (x - x1) - dx * (y - y1)) / norm if norm else ((x - x1) ** 2 + (y - y1) ** 2) ** 0.5
            if d > best:
                best, at = d, i
        if best > tol:
            keep.add(at); stack += [(a, at), (at, b)]
    return [[round(pts[i][0], 4), round(pts[i][1], 4)] for i in sorted(keep)]

def shapes(zips):
    out = {}
    for st in STATES:
        for f in json.load(fetch(GEO.format(st)))["features"]:
            z = f["properties"]["ZCTA5CE10"]
            if z not in zips:
                continue
            g = f["geometry"]
            polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
            rings = [simplify(r) for p in polys for r in p]
            out[z] = [r for r in rings if len(r) > 3]
    return out

CENSUS = "https://raw.githubusercontent.com/uscensusbureau/citysdk/master/v2/GeoJSON/500k/2020/county.json"

def county_lines():
    """Límites de condado de la Oficina del Censo, 1:500k, 2020."""
    res = {}
    for f in json.load(fetch(CENSUS))["features"]:
        p, g = f["properties"], f["geometry"]
        name = COUNTIES.get(int(p["GEOID"]))
        if name:
            polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
            res[name] = [simplify(r) for poly in polys for r in poly]
    return res

ACS_YEAR = 2024  # quinquenio 2020-2024
ACS = ("https://www2.census.gov/programs-surveys/acs/summary_file/{y}/table-based-SF/data/5YRData/"
       "acsdt5y{y}-b03002.dat")
# columnas de la tabla B03002: total, blanco, negro y asiático (no hispanos) e hispano de cualquier raza
RACE = {"total": "B03002_E001", "white": "B03002_E003", "black": "B03002_E004",
        "asian": "B03002_E006", "hisp": "B03002_E012"}

def census(zips):
    out = {}
    for ch in pd.read_csv(fetch(ACS.format(y=ACS_YEAR)), sep="|", usecols=["GEO_ID", *RACE.values()],
                          chunksize=100_000, dtype={"GEO_ID": str}):
        ch = ch[ch["GEO_ID"].str.startswith("860Z200US")]  # 860 = área de código postal (ZCTA)
        for r in ch.to_dict("records"):
            z = r["GEO_ID"][-5:]
            if z in zips and r[RACE["total"]] > 0:
                out[z] = {k: int(r[c]) for k, c in RACE.items()}
    return out

def main():
    zz = pd.read_csv(fetch(Z.format("Zip")), dtype={"RegionName": str})
    names = county_names()
    zz = with_fips(zz, names)
    zz = zz.assign(zip=zz["RegionName"].str.zfill(5)).set_index("zip")
    wanted = set(zz.index)

    cols = ["month_date_yyyymm", "postal_code", "quality_flag"] + [c for c, _, _ in METRICS.values() if c]
    req = urllib.request.Request(ZIP_RDC, headers={"User-Agent": "dmv-housing-dashboard"})
    parts = []
    with urllib.request.urlopen(req, timeout=900) as r:  # ~850 MB: se filtra por bloques
        for ch in pd.read_csv(r, usecols=cols, chunksize=100_000, dtype={"postal_code": str}, low_memory=False):
            ch["month_date_yyyymm"] = pd.to_numeric(ch["month_date_yyyymm"], errors="coerce")
            ch["zip"] = ch["postal_code"].str.zfill(5)
            parts.append(ch[ch["zip"].isin(wanted) & (ch["month_date_yyyymm"] >= START)])
    d = pd.concat(parts)
    months = sorted(int(x) for x in d["month_date_yyyymm"].unique())
    labels = [f"{x // 100}-{x % 100:02d}" for x in months]
    zcols = {c[:7]: c for c in zz.columns if c[:2] == "20"}

    geo = shapes(wanted)
    info = {}
    for z, sub in d.groupby("zip"):
        if z not in geo:
            continue
        sub = sub.drop_duplicates("month_date_yyyymm").set_index("month_date_yyyymm").reindex(months)
        if pd.isna(sub["active_listing_count"].iloc[-1]):
            continue
        s = {k: [clean(v) for v in sub[c]] for k, (c, _, _) in METRICS.items() if c}
        s["zhvi"] = [clean(zz.at[z, zcols[m]], 0) if m in zcols else None for m in labels]
        s["flag"] = [0 if pd.isna(v) else int(v) for v in sub["quality_flag"]]
        city = zz.at[z, "City"]
        info[z] = {"city": "" if pd.isna(city) else city, "county": COUNTIES[zz.at[z, "fips"]], "s": s}
    race = census(set(info))
    for z, v in race.items():
        info[z]["race"] = v
    data = {"acs": f"{ACS_YEAR - 4}-{ACS_YEAR}", "months": labels, "metrics": {k: {"label": v[1], "fmt": v[2]} for k, v in METRICS.items()},
            "zips": info, "counties": county_lines(), "shapes": {z: geo[z] for z in geo}}
    with open("docs/zips.js", "w") as f:
        f.write("window.ZIPS=" + json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + ";\n")

    nb = pd.read_csv(fetch(Z.format("Neighborhood")))
    nb = with_fips(nb, names)
    mc = sorted(c for c in nb.columns if c[:2] == "20")
    rows = [[r["RegionName"], "" if pd.isna(r["City"]) else r["City"], COUNTIES[r["fips"]],
             clean(r[mc[-1]], 0), clean(r[mc[-13]], 0), clean(r[mc[-61]], 0)]
            for _, r in nb.iterrows() if not pd.isna(r[mc[-1]])]
    with open("docs/barrios.js", "w") as f:
        f.write("window.BARRIOS=" + json.dumps({"month": mc[-1][:7], "rows": rows}, ensure_ascii=False,
                                               separators=(",", ":"), allow_nan=False) + ";\n")
    excel(info, labels, rows, mc[-1][:7])
    print("ZIP con datos del Censo:", len(race), "de", len(info))
    print("ZIP:", len(info), "| sin datos o sin límite:", len(wanted) - len(info), "| barrios:", len(rows),
          "|", labels[0], "a", labels[-1])

def excel(info, labels, rows, nmonth):
    wb = load_workbook("docs/dmv_vivienda.xlsx")
    head, bold = PatternFill("solid", fgColor="1F4E79"), Font(bold=True, color="FFFFFF")
    def sheet(name, header, widths):
        if name in wb.sheetnames:
            del wb[name]
        ws = wb.create_sheet(name); ws.append(header); ws.freeze_panes = "B2"
        for c in ws[1]:
            c.font, c.fill = bold, head
        for i, w in enumerate(widths):
            ws.column_dimensions[chr(65 + i)].width = w
        return ws
    for k, (_, label, kind) in METRICS.items():
        ws = sheet("ZIP " + k, ["ZIP", "Ciudad", "Jurisdicción", f"{label} {labels[-1]}",
                                f"{label} {labels[-13]}", "Var. interanual"], [8, 18, 22, 36, 36, 16])
        last = len(labels) - 1
        while last > 12 and all(v["s"][k][last] is None for v in info.values()):
            last -= 1
        ws.cell(1, 4).value, ws.cell(1, 5).value = f"{label} {labels[last]}", f"{label} {labels[last - 12]}"
        for i, (z, v) in enumerate(sorted(info.items()), 2):
            f = f'=IFERROR((D{i}-E{i})*100,"")' if kind == "pct" else f'=IFERROR(IF(D{i}="","",D{i}/E{i}-1),"")'
            ws.append([z, v["city"], v["county"], v["s"][k][last], v["s"][k][last - 12], f])
            for c in (4, 5):
                ws.cell(i, c).number_format = {"usd": "$#,##0", "int": "#,##0", "pct": "0.0%"}[kind]
            ws.cell(i, 6).number_format = '+0.0" pp";-0.0" pp"' if kind == "pct" else "+0.0%;-0.0%"
    ws = sheet("Barrios Zillow", ["Barrio", "Ciudad", "Jurisdicción", f"Valor {nmonth}", "Valor 1 año antes",
                                  "Valor 5 años antes", "Var. 1 año", "Var. 5 años"], [30, 18, 22, 16, 18, 18, 12, 12])
    for i, r in enumerate(sorted(rows, key=lambda r: (r[2], r[0])), 2):
        ws.append(r + [f'=IFERROR(IF(E{i}="","",D{i}/E{i}-1),"")', f'=IFERROR(IF(F{i}="","",D{i}/F{i}-1),"")'])
        for c in (4, 5, 6):
            ws.cell(i, c).number_format = "$#,##0"
        for c in (7, 8):
            ws.cell(i, c).number_format = "+0.0%;-0.0%"
    ws = sheet("Censo", ["ZIP", "Ciudad", "Jurisdicción", "Población total", "Hispanos", "Blancos no hisp.",
                         "Negros no hisp.", "Asiáticos no hisp.", "% hispano", "% blanco", "% negro",
                         "% asiático", "% otros"], [8, 18, 22, 16, 12, 18, 18, 20, 12, 12, 12, 12, 12])
    i = 1
    for z, v in sorted(info.items()):
        if "race" not in v:
            continue
        i += 1; r = v["race"]
        ws.append([z, v["city"], v["county"], r["total"], r["hisp"], r["white"], r["black"], r["asian"]]
                  + [f"={c}{i}/$D{i}" for c in "EFGH"] + [f"=1-SUM(I{i}:L{i})"])
        for c in range(4, 9):
            ws.cell(i, c).number_format = "#,##0"
        for c in range(9, 14):
            ws.cell(i, c).number_format = "0.0%"
    wb.save("docs/dmv_vivienda.xlsx")

if __name__ == "__main__":
    main()
