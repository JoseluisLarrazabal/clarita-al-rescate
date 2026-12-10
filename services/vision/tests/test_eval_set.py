import csv
from pathlib import Path

from app.eval_set import validate

COLS = ["foto", "perro_id", "fuente", "fecha", "zona", "contexto", "condicion", "tamano",
        "color", "consentimiento"]  # fmt: skip


def row(foto: str, dog: str, fecha: str = "2026-12-12", ctx: str = "calle", **kw: str) -> dict:
    base = dict(foto=foto, perro_id=dog, fuente="voluntario", fecha=fecha, zona="Sarco",
                contexto=ctx, condicion="noche;lejos", tamano="mediano", color="negro",
                consentimiento="R01")  # fmt: skip
    return base | kw


def good_rows() -> list[dict]:
    return [
        row("P1_a.jpg", "P1"), row("P1_b.jpg", "P1", fecha="2026-12-13"),
        row("P2_a.jpg", "P2"), row("P2_b.jpg", "P2", ctx="casa"),
    ]  # fmt: skip


def build(tmp: Path, rows: list[dict], files: list[str] | None = None) -> Path:
    (tmp / "fotos").mkdir()
    for name in files if files is not None else [r["foto"] for r in rows]:
        (tmp / "fotos" / name).write_bytes(b"x")
    with (tmp / "perros.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, COLS)
        w.writeheader()
        w.writerows(rows)
    return tmp


def errors(tmp: Path, rows: list[dict], **kw) -> list[str]:
    return validate(build(tmp, rows, kw.pop("files", None)), min_dogs=2, **kw).errors


def test_valid(tmp_path: Path) -> None:
    r = validate(build(tmp_path, good_rows()), min_dogs=2)
    assert r.errors == []
    assert (r.dogs, r.photos, r.street_pct) == (2, 4, 75.0)


def test_default_min_dogs(tmp_path: Path) -> None:
    assert any("mínimo 150" in e for e in validate(build(tmp_path, good_rows())).errors)


def test_single_photo_dog(tmp_path: Path) -> None:
    assert any(
        "P3: solo 1 foto" in e for e in errors(tmp_path, [*good_rows(), row("P3_a.jpg", "P3")])
    )


def test_same_date_context(tmp_path: Path) -> None:
    rows = good_rows()
    rows[1] = row("P1_b.jpg", "P1")
    assert any("misma fecha y contexto" in e for e in errors(tmp_path, rows))


def test_missing_consent(tmp_path: Path) -> None:
    rows = good_rows()
    rows[0]["consentimiento"] = ""
    assert any("consentimiento vacío" in e for e in errors(tmp_path, rows))


def test_bad_enum(tmp_path: Path) -> None:
    rows = good_rows()
    rows[0]["tamano"] = "enorme"
    rows[1]["condicion"] = "noche;volando"
    es = errors(tmp_path, rows)
    assert any("tamano inválido" in e for e in es)
    assert any("condicion inválida" in e for e in es)


def test_missing_file(tmp_path: Path) -> None:
    files = [r["foto"] for r in good_rows()][1:]
    assert any("no existe fotos/P1_a.jpg" in e for e in errors(tmp_path, good_rows(), files=files))


def test_orphan_file(tmp_path: Path) -> None:
    files = [r["foto"] for r in good_rows()] + ["extra.jpg"]
    assert any(
        "huérfana" in e and "extra.jpg" in e for e in errors(tmp_path, good_rows(), files=files)
    )


def test_low_street_pct(tmp_path: Path) -> None:
    rows = [r | {"contexto": "casa"} for r in good_rows()]
    rows[0]["fecha"] = "2026-12-01"
    assert any("fotos de calle" in e for e in errors(tmp_path, rows))


def test_address_like_zona(tmp_path: Path) -> None:
    for zona in ("Calle Bolívar 123", "Av. Blanco Galindo #45", "Sarco 1234 calle"):
        rows = good_rows()
        rows[0]["zona"] = zona
        d = tmp_path / zona.split()[0]
        d.mkdir(exist_ok=True)
        assert any("dirección exacta" in e for e in errors(d, rows)), zona


def test_bom_csv(tmp_path: Path) -> None:
    build(tmp_path, good_rows())
    csv_path = tmp_path / "perros.csv"
    csv_path.write_bytes(b"\xef\xbb\xbf" + csv_path.read_bytes())
    assert validate(tmp_path, min_dogs=2).errors == []


def test_os_junk_ignored(tmp_path: Path) -> None:
    files = [r["foto"] for r in good_rows()] + [".DS_Store", "Thumbs.db", "desktop.ini"]
    assert errors(tmp_path, good_rows(), files=files) == []


def test_duplicate_photo(tmp_path: Path) -> None:
    rows = [*good_rows(), row("P1_a.jpg", "P1", fecha="2026-12-14")]
    es = errors(tmp_path, rows)
    assert any("línea 6: foto repetida (P1_a.jpg)" in e for e in es)
    assert not any("solo" in e for e in es)


def test_semicolon_separator_hint(tmp_path: Path) -> None:
    (tmp_path / "perros.csv").write_text("foto;perro_id;fecha\n", encoding="utf-8")
    assert any("¿separador ';'?" in e for e in validate(tmp_path).errors)


def test_compact_date_rejected(tmp_path: Path) -> None:
    rows = good_rows()
    rows[0]["fecha"] = "20261212"
    assert any("fecha no es YYYY-MM-DD" in e for e in errors(tmp_path, rows))


def test_foto_must_be_plain_name(tmp_path: Path) -> None:
    rows = good_rows()
    rows[0]["foto"] = "../x.jpg"
    es = errors(tmp_path, rows, files=["P1_b.jpg", "P2_a.jpg", "P2_b.jpg"])
    assert any("foto debe ser solo el nombre del archivo (../x.jpg)" in e for e in es)
    assert not any("no existe" in e for e in es)


def test_missing_color(tmp_path: Path) -> None:
    rows = good_rows()
    rows[0]["color"] = ""
    assert any("color vacío" in e for e in errors(tmp_path, rows))
