"""Validador del set de evaluación (docs/research/kit-set-evaluacion.md, CLA-24)."""

import csv
import re
import sys
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

CONDICIONES = {"noche", "lejos", "perfil", "borrosa", "parcial", "buena"}
ENUMS = {
    "contexto": {"calle", "refugio", "casa"},
    "fuente": {"refugio", "grupo", "voluntario"},
    "tamano": {"chico", "mediano", "grande"},
}
JUNK = {"thumbs.db", "desktop.ini"}
REQUIRED = ["foto", "perro_id", "fecha", "zona", "condicion", "consentimiento", "color", *ENUMS]
# Heurística de dirección: '#' o un dígito seguido de palabra de calle (o al revés: "calle 5").
ADDRESS = re.compile(
    r"#|\d+\s*(calle|av|avenida|pasaje|esq|esquina|nro|numero)\b"
    r"|\b(calle|av|avenida|pasaje|esq|esquina)\.?\s*\w*\s*\d",
    re.I,
)


@dataclass
class Report:
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    dogs: int = 0
    photos: int = 0
    street_pct: float = 0.0


def validate(set_dir: Path, min_dogs: int = 150, min_street_pct: float = 40.0) -> Report:
    r = Report()
    csv_path = set_dir / "perros.csv"
    if not csv_path.is_file():
        r.errors.append("falta perros.csv")
        return r
    with csv_path.open(newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        header = reader.fieldnames or []
        missing = [c for c in REQUIRED if c not in header]
        if missing:
            hint = (
                " (¿separador ';'? exportar CSV con comas)" if any(";" in h for h in header) else ""
            )
            r.errors.append(f"faltan columnas: {', '.join(missing)}{hint}")
            return r
        rows = list(reader)

    listed: set[str] = set()
    contexts: dict[str, set[tuple[str, str]]] = {}
    photos_per_dog: dict[str, int] = {}
    street = 0
    for n, row in enumerate(rows, start=2):  # línea 1 = encabezado
        row = {k: (v or "").strip() for k, v in row.items() if k}
        for c in REQUIRED:
            if not row.get(c):
                r.errors.append(f"línea {n}: {c} vacío")
        try:
            if row["fecha"]:
                if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", row["fecha"]):
                    raise ValueError
                date.fromisoformat(row["fecha"])
        except ValueError:
            r.errors.append(f"línea {n}: fecha no es YYYY-MM-DD ({row['fecha']})")
        for c, allowed in ENUMS.items():
            if row[c] and row[c] not in allowed:
                r.errors.append(f"línea {n}: {c} inválido ({row[c]})")
        for cond in filter(None, row["condicion"].split(";")):
            if cond.strip() not in CONDICIONES:
                r.errors.append(f"línea {n}: condicion inválida ({cond})")
        if ADDRESS.search(row["zona"]):
            r.errors.append(f"línea {n}: zona parece dirección exacta ({row['zona']})")
        duplicate = row["foto"] in listed
        if duplicate:
            r.errors.append(f"línea {n}: foto repetida ({row['foto']})")
        if row["foto"]:
            listed.add(row["foto"])
            if Path(row["foto"]).name != row["foto"]:
                r.errors.append(
                    f"línea {n}: foto debe ser solo el nombre del archivo ({row['foto']})"
                )
            elif not (set_dir / "fotos" / row["foto"]).is_file():
                r.errors.append(f"línea {n}: no existe fotos/{row['foto']}")
        if row["perro_id"]:
            contexts.setdefault(row["perro_id"], set()).add((row["fecha"], row["contexto"]))
            photos_per_dog[row["perro_id"]] = photos_per_dog.get(row["perro_id"], 0) + (
                not duplicate
            )
        street += row["contexto"] == "calle"

    fotos_dir = set_dir / "fotos"
    on_disk = (
        {
            p.name
            for p in fotos_dir.iterdir()
            if p.is_file() and not p.name.startswith(".") and p.name.lower() not in JUNK
        }
        if fotos_dir.is_dir()
        else set()
    )
    r.errors += [f"foto huérfana (no está en el CSV): {name}" for name in sorted(on_disk - listed)]

    for dog, n_photos in sorted(photos_per_dog.items()):
        if n_photos < 2:
            r.errors.append(f"{dog}: solo {n_photos} foto (mínimo 2)")
        elif len(contexts[dog]) < 2:
            r.errors.append(f"{dog}: todas las fotos tienen la misma fecha y contexto")

    r.dogs, r.photos = len(photos_per_dog), len(rows)
    r.street_pct = 100 * street / len(rows) if rows else 0.0
    if r.dogs < min_dogs:
        r.errors.append(f"perros distintos: {r.dogs} (mínimo {min_dogs})")
    if r.street_pct < min_street_pct:
        r.errors.append(f"fotos de calle: {r.street_pct:.0f} % (mínimo {min_street_pct:.0f} %)")
    return r


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print("uso: python -m app.eval_set <carpeta-del-set>")
        return 2
    r = validate(Path(argv[1]))
    print(f"Perros: {r.dogs} · Fotos: {r.photos} · Calle: {r.street_pct:.0f} %")
    for w in r.warnings:
        print(f"AVISO: {w}")
    for e in r.errors:
        print(f"ERROR: {e}")
    print("Set INVÁLIDO" if r.errors else "Set válido")
    return 1 if r.errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
