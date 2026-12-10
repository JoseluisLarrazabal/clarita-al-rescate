"""Detector de perro (CLA-26). Protocolo: docs/plan-benchmark-preliminar.md, "Detector de perro".

Uso (desde services/vision):
    uv run --group bench python -m bench.run_detector \
        --tulum ~/datasets/clarita-proxy/tulum \
        --coco ~/datasets/clarita-proxy/coco-neg \
        --out bench/results/detector.json

Las imágenes, pesos y la cache de detecciones viven fuera del repo (~/.cache/clarita-bench).
COCO val2017: anotaciones en <coco>/annotations/instances_val2017.json; las 300 fotos se bajan
una a una a <coco>/images si faltan (a un nombre temporal y luego os.replace).
Se evalúan dos modos con la misma regla: "dog" (solo la clase dog) y "animal" (dog, cat, horse,
sheep, cow, bear; el modo animal acepta animales por diseño).
"""

import argparse
import csv
import json
import math
import os
import re
import urllib.request
from pathlib import Path

import numpy as np

from app.crop import choose_dog, clamp_box
from bench.detect import ANIMALS, DETECTORS, DOG, Detector, detect_all, only, open_rgb

SEED = 0
MAX_FR = 0.05  # falsos rechazos máximos en la mitad de calibración
COCO_DOG = 18
COCO_CONFUSABLE = {17: "gato", 19: "caballo", 20: "oveja", 21: "vaca", 23: "oso"}
N_NEG, N_CONF = 300, 150
# Tamaño relativo (área de la caja / área de la foto). Fijado antes de medir.
SIZE_BINS = (("<2%", 0.0, 0.02), ("2-10%", 0.02, 0.10), (">=10%", 0.10, math.inf))


def wilson(k: int, n: int, z: float = 1.959964) -> tuple[float, float]:
    """IC de Wilson al 95 % para k de n."""
    if n == 0:
        return (math.nan, math.nan)
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (max(0.0, c - h), min(1.0, c + h))


def rate(k: int, n: int) -> dict:
    if n == 0:  # JSON no admite NaN
        return {"k": k, "n": n, "rate": None, "ci95": [None, None]}
    lo, hi = wilson(k, n)
    return {"k": k, "n": n, "rate": round(k / n, 4), "ci95": [round(lo, 4), round(hi, 4)]}


# ---------------------------------------------------------------- datos
def photo_file(label: str) -> str:
    """`X(0)` -> `X_0_.jpg`; el sufijo ` (NOTE)` no es parte del archivo."""
    label = re.sub(r"\s*\(NOTE\)\s*$", "", label.strip())
    return re.sub(r"\((\d+)\)", r"_\1_", label) + ".jpg"


def load_tulum(root: Path) -> list[dict]:
    """Una entrada por foto con fila en el CSV (una fila por perro): perros y Total_Dogs."""
    files = {p.name for p in (root / "fotos").glob("*.jpg")}
    photos: dict[str, dict] = {}
    with open(root / "FRD_Image_Data_Final.csv", encoding="utf-8-sig", errors="replace") as fh:
        for row in csv.DictReader(fh):
            name = photo_file(row["Photo_Label"])
            if name not in files:  # "No Photo", notas de voz, capturas
                continue
            p = photos.setdefault(
                name, dict(path=root / "fotos" / name, dogs=set(), total=0, row=row)
            )  # row: primera fila de la foto (fecha, hora, GPS, atributos) para la fase 2
            p["dogs"].add(row["Dog_ID_No"].strip() or f"?{name}")
            p["total"] = max(p["total"], int(row["Total_Dogs"] or 0))
    return [photos[k] for k in sorted(photos)]


def split_by_dog(photos: list[dict], seed: int = SEED) -> np.ndarray:
    """True = calibración. Perros unidos si comparten foto; cada grupo cae entero en un lado."""
    parent: dict[str, str] = {}

    def find(x):
        parent.setdefault(x, x)
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for p in photos:
        d = sorted(p["dogs"])
        for other in d[1:]:
            parent[find(other)] = find(d[0])
    groups: dict[str, list[int]] = {}
    for i, p in enumerate(photos):
        groups.setdefault(find(sorted(p["dogs"])[0]), []).append(i)
    # orden fijo de los grupos para que la semilla dé siempre el mismo corte
    order = sorted(groups.values(), key=lambda g: photos[g[0]]["path"].name)
    cal = np.zeros(len(photos), dtype=bool)
    n = 0
    for j in np.random.default_rng(seed).permutation(len(order)):
        if n >= len(photos) / 2:
            break
        cal[order[j]] = True
        n += len(order[j])
    return cal


def select_negatives(coco: Path, seed: int = SEED) -> list[dict]:
    """300 fotos de val2017 sin perro: 150 con gato/caballo/oveja/vaca/oso y 150 sin ellos."""
    ann = json.loads((coco / "annotations" / "instances_val2017.json").read_text())
    cats: dict[int, set[int]] = {}
    for a in ann["annotations"]:
        cats.setdefault(a["image_id"], set()).add(a["category_id"])
    info = {i["id"]: i["file_name"] for i in ann["images"]}
    for name in info.values():
        if Path(name).name != name:
            raise ValueError(f"nombre de archivo inválido en COCO: {name}")
    ids = sorted(i for i in info if COCO_DOG not in cats.get(i, set()))
    conf = [i for i in ids if cats.get(i, set()) & COCO_CONFUSABLE.keys()]
    other = [i for i in ids if not cats.get(i, set()) & COCO_CONFUSABLE.keys()]
    rng = np.random.default_rng(seed)
    pick = [(i, True) for i in rng.choice(conf, N_CONF, replace=False)]
    pick += [(i, False) for i in rng.choice(other, N_NEG - N_CONF, replace=False)]
    out = []
    (coco / "images").mkdir(exist_ok=True)
    for i, is_conf in pick:
        f = coco / "images" / info[int(i)]
        if not f.exists():
            tmp = f.with_suffix(".part")  # una interrupción no deja un archivo truncado
            url = f"https://s3.amazonaws.com/images.cocodataset.org/val2017/{info[int(i)]}"
            urllib.request.urlretrieve(url, tmp)
            os.replace(tmp, f)
        out.append(dict(path=f, conf=is_conf))
    return out


def image_size(path: Path) -> tuple[int, int]:
    return open_rgb(path).size  # (ancho, alto) ya girada según EXIF


# ---------------------------------------------------------------- reglas
def best_score(dets, size) -> float:
    """Mayor puntaje entre cajas válidas (0 si no hay)."""
    return max([s for b, s in dets if clamp_box(b, size) is not None], default=0.0)


def calibrate(scores_cal: np.ndarray, max_fr: float = MAX_FR) -> float:
    """Umbral más alto que deja los falsos rechazos (puntaje máximo < umbral) en <= max_fr."""
    s = np.sort(scores_cal)
    allowed = int(math.floor(max_fr * len(s) + 1e-9))
    if s[allowed] <= 0:
        raise ValueError(
            f"Calibración imposible: más de {max_fr:.0%} de las fotos no tienen caja válida "
            "(puntaje 0); el umbral sería 0. Revisar las detecciones o las fotos de calibración."
        )
    t = math.floor(s[allowed] * 1e4) / 1e4  # hacia abajo: nunca rechaza más de lo calculado
    assert (s < t).sum() <= allowed
    return t


def top_rel_area(dets, size) -> float | None:
    """Área relativa de la caja de mayor puntaje (sin umbral); None si no hay ninguna."""
    ok = [(s, clamp_box(b, size)) for b, s in dets]
    ok = [(s, b) for s, b in ok if b is not None]
    if not ok:
        return None
    b = max(ok, key=lambda t: t[0])[1]
    return (b[2] - b[0]) * (b[3] - b[1]) / (size[0] * size[1])


def choose_detector(res: dict, mode: str, group: str) -> dict:
    """Menos falsos aceptados en `group`; si los IC de Wilson se solapan, el más rápido."""
    (a, ra), (b, rb) = sorted(res.items())
    fa, fb = ra["modes"][mode][group], rb["modes"][mode][group]
    overlap = fa["ci95"][0] <= fb["ci95"][1] and fb["ci95"][0] <= fa["ci95"][1]
    if overlap:
        win = a if ra["latency_ms"] <= rb["latency_ms"] else b
        why = f"IC 95 % de {group} se solapan: gana el más rápido en CPU"
    else:
        win = a if fa["rate"] < fb["rate"] else b
        why = f"IC 95 % de {group} no se solapan: gana el de menos falsos aceptados"
    return {"mode": mode, "group": group, "chosen": win, "reason": why, "ci_overlap": overlap}


# ---------------------------------------------------------------- evaluación
MODES = {"dog": {DOG}, "animal": set(ANIMALS)}


def mode_result(tdets, tsizes, ndets, nsizes, tulum, cal, conf):
    """Métricas de un modo (cajas ya filtradas por clase) con la misma regla de calibración."""
    score = np.array([best_score(d, s) for d, s in zip(tdets, tsizes, strict=True)])
    thr = calibrate(score[cal])
    held = ~cal
    reject = score < thr
    # la regla de recorte usa el mismo criterio (puntaje >= umbral) sobre cajas válidas
    assert all(
        (choose_dog(d, thr, s) is None) == bool(r)
        for d, s, r in zip(tdets, tsizes, reject, strict=True)
    )
    single = np.array([p["total"] == 1 for p in tulum])
    fa = np.array([choose_dog(d, thr, s) is not None for d, s in zip(ndets, nsizes, strict=True)])
    nboxes = np.array([len(c.boxes) if (c := choose_dog(d, thr, s)) else 0
                       for d, s in zip(tdets, tsizes, strict=True)])  # fmt: skip
    bins = {}
    rel = [top_rel_area(d, s) for d, s in zip(tdets, tsizes, strict=True)]
    for label, lo, hi in (*SIZE_BINS, ("sin caja >=0.01", None, None)):
        m = np.array([(r is None) if lo is None else (r is not None and lo <= r < hi) for r in rel])
        m &= held & single
        bins[label] = rate(int(reject[m].sum()), int(m.sum()))
    nscore = np.array([best_score(d, s) for d, s in zip(ndets, nsizes, strict=True)])
    res = dict(
        threshold=thr,
        calibration=dict(false_reject=rate(int(reject[cal].sum()), int(cal.sum()))),
        false_reject_heldout=rate(int(reject[held].sum()), int(held.sum())),
        false_reject_heldout_single_dog=rate(
            int(reject[held & single].sum()), int((held & single).sum())
        ),
        false_reject_by_rel_size_heldout_single_dog=bins,
        # "other" = las 150 fotos sin animales: en modo animal es el grupo que importa
        false_accept_all=rate(int(fa.sum()), len(fa)),
        false_accept_confusable=rate(int(fa[conf].sum()), int(conf.sum())),
        false_accept_other=rate(int(fa[~conf].sum()), int((~conf).sum())),
        single_dog_photos_with_multiple_boxes=dict(
            all=rate(int((nboxes[single] > 1).sum()), int(single.sum())),
            heldout=rate(int((nboxes[held & single] > 1).sum()), int((held & single).sum())),
        ),
        # DESCRIPTIVO, no se usa para elegir nada: qué pasaría con umbrales "normales"
        sensitivity={
            str(t): dict(
                false_reject_heldout=rate(int((score[held] < t).sum()), int(held.sum())),
                false_accept_all=rate(int((nscore >= t).sum()), len(nscore)),
                false_accept_confusable=rate(int((nscore[conf] >= t).sum()), int(conf.sum())),
                false_accept_other=rate(int((nscore[~conf] >= t).sum()), int((~conf).sum())),
            )
            for t in (0.3, 0.5)
        },
    )
    return res, dict(dets=tdets + ndets, sizes=tsizes + nsizes, thr=thr, reject=reject, fa=fa)


def evaluate(name, tulum, cal, neg, cache_dir):
    det = Detector(name)
    paths = [p["path"] for p in tulum] + [n["path"] for n in neg]
    dets = detect_all(det, paths, cache_dir)
    sizes = [image_size(p) for p in paths]
    nt = len(tulum)
    conf = np.array([n["conf"] for n in neg])
    modes, extras = {}, {}
    for mode, classes in MODES.items():
        md = [only(d, classes) for d in dets]
        modes[mode], extras[mode] = mode_result(
            md[:nt], sizes[:nt], md[nt:], sizes[nt:], tulum, cal, conf
        )
    import torch

    res = dict(
        hf=DETECTORS[name]["hf"],
        revision=det.identity.split("|")[0].split("@")[1],
        licence=DETECTORS[name]["licence"],
        latency_ms=round(det.latency_ms(open_rgb(paths[0])), 1),
        threads=torch.get_num_threads(),
        modes=modes,
    )
    return res, extras


def montage(items, cols, tile, out):
    from PIL import Image, ImageDraw

    rows = math.ceil(len(items) / cols)
    sheet = Image.new("RGB", (cols * tile, rows * (tile + 14)), "white")
    for k, (img, label) in enumerate(items):
        img = img.copy()
        img.thumbnail((tile, tile))
        x, y = (k % cols) * tile, (k // cols) * (tile + 14)
        sheet.paste(img, (x, y + 14))
        ImageDraw.Draw(sheet).text((x + 2, y + 1), label, fill="black")
    sheet.save(out, quality=88)


def draw_boxes(img, dets, thr):
    from PIL import ImageDraw

    d = ImageDraw.Draw(img)
    w = max(3, img.width // 200)
    for b, s in dets:
        d.rectangle(b, outline="lime" if s >= thr else "red", width=w)
    return img


def make_montages(name, tulum, cal, neg, extra, out: Path):
    out.mkdir(parents=True, exist_ok=True)
    nt = len(tulum)
    dets, sizes, thr = extra["dets"], extra["sizes"], extra["thr"]
    rng = np.random.default_rng(SEED)
    held_ok = [i for i in np.flatnonzero(~cal) if not extra["reject"][i]]
    crops = []
    for i in rng.choice(held_ok, min(24, len(held_ok)), replace=False):
        c = choose_dog(dets[i], thr, sizes[i])
        crops.append(
            (open_rgb(tulum[i]["path"]).crop(tuple(map(int, c.main))), f"{i} s={c.main_score:.2f}")
        )
    montage(crops, 6, 260, out / f"{name}-crops.jpg")
    fr = [i for i in np.flatnonzero(~cal) if extra["reject"][i]]
    items = [
        (draw_boxes(open_rgb(tulum[i]["path"]), dets[i], thr), f"FR {i} dogs={tulum[i]['total']}")
        for i in fr
    ]
    if items:
        montage(items, 6, 260, out / f"{name}-false-rejects.jpg")
    # solo los 150 negativos sin animales; al azar, no los primeros
    nonanimal = [j for j in np.flatnonzero(extra["fa"]) if not neg[j]["conf"]]
    fa = sorted(rng.permutation(nonanimal)[:12])
    items = [
        (draw_boxes(open_rgb(neg[j]["path"]), dets[nt + j], thr), f"FA {j} {neg[j]['path'].stem}")
        for j in fa
    ]
    if items:
        montage(items, 4, 300, out / f"{name}-false-accepts-nonanimal.jpg")
    print(f"montajes en {out}: {len(crops)} recortes, {len(fr)} FR, {len(fa)} FA")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tulum", type=Path, required=True)
    ap.add_argument("--coco", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--cache", type=Path, default=Path("~/.cache/clarita-bench").expanduser())
    ap.add_argument("--montage", type=Path, help="carpeta (fuera del repo) para las revisiones")
    a = ap.parse_args()

    tulum = load_tulum(a.tulum.expanduser())
    cal = split_by_dog(tulum)
    neg = select_negatives(a.coco.expanduser())
    out = {
        "protocol": "docs/plan-benchmark-preliminar.md",
        "seed": SEED,
        "max_false_reject_calibration": MAX_FR,
        "data": {
            "tulum_photos": len(tulum),
            "tulum_dogs": len({d for p in tulum for d in p["dogs"]}),
            "tulum_single_dog_photos": sum(p["total"] == 1 for p in tulum),
            "calibration_photos": int(cal.sum()),
            "heldout_photos": int((~cal).sum()),
            "negatives": len(neg),
            "negatives_confusable": sum(n["conf"] for n in neg),
        },
        "detectors": {},
    }
    extras = {}
    for name in DETECTORS:
        res, extras[name] = evaluate(name, tulum, cal, neg, a.cache)
        out["detectors"][name] = res
        print(name, json.dumps(res, ensure_ascii=False), flush=True)
    # modo dog: todos los negativos; modo animal: las 150 sin animales (los animales se aceptan
    # por diseño). La decisión de la app es la del modo animal.
    out["choice"] = {
        "dog": choose_detector(out["detectors"], "dog", "false_accept_all"),
        "animal": choose_detector(out["detectors"], "animal", "false_accept_other"),
    }
    print(out["choice"])
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    if a.montage:
        c = out["choice"]["animal"]["chosen"]
        make_montages(c, tulum, cal, neg, extras[c]["animal"], a.montage)


if __name__ == "__main__":
    main()
