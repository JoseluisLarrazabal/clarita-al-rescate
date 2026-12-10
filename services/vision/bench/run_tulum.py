"""Fase 2 del benchmark (CLA-27): Tulum, recorte e híbrido.

Protocolo: docs/plan-benchmark-preliminar.md, secciones "Fase 2 — Tulum" y "Fase 2 — ajustes".

Uso (desde services/vision):
    uv run --group bench python -m bench.run_tulum \
        --tulum ~/datasets/clarita-proxy/tulum --out bench/results/preliminar-tulum.json

Imágenes, embeddings, pesos y montajes viven fuera del repo (cache en ~/.cache/clarita-bench).
El JSON solo trae agregados.
"""

import argparse
import json
import math
from datetime import datetime
from pathlib import Path

import numpy as np

from app import eval_metrics as em
from app.crop import choose_dog, expand_box
from bench.detect import ANIMALS, Detector, detect_all, only, open_rgb
from bench.run_benchmark import (
    MODELS,
    N_BOOT,
    SEED,
    embed_all,
    file_sig,
    item_scores,
    spaced,
    summary_short,
)
from bench.run_detector import load_tulum

KS = (1, 5, 10)
GALLERY_MAX = 5
# Pesos del híbrido, fijados en el plan antes de ver resultados (no se ajustan con estos datos).
W_COS, W_GEO, W_TIME = 0.7, 0.2, 0.1
GEO_KM, TIME_DAYS = 2.0, 14.0
FAR_KM = 0.2  # análisis exploratorio: pares a más de 200 m
MIN_DOGS_FAR = 5
# full y crop son los preregistrados; los letterbox se añadieron tras la revisión (ver el doc).
INPUTS = ("full", "crop", "background", "full_letterbox", "crop_letterbox")
# Zona de Tulum (con holgura): una coordenada fuera de aquí es un error de captura.
LAT_RANGE, LON_RANGE = (19.9, 20.5), (-87.7, -87.2)
# Fotos de un solo perro revisadas a ojo con las cajas dibujadas, SIN mirar rangos: nadie ve un
# perro (manubrio, nota escrita, camino vacío). Lejanas, movidas o dudosas se conservan.
NO_DOG_PHOTOS = frozenset(
    {
        "20210217_181149.jpg",  # manubrio y nota escrita
        "20210217_182122.jpg",  # manubrio y texto
        "20210213_095934.jpg",  # camino vacío con pared
        "20210215_184902.jpg",  # patio movido, sin perro (las fotos vecinas sí lo muestran)
    }
)
DETECTOR = "dfine-s"
DETECTOR_JSON = Path(__file__).parent / "results" / "detector.json"
ATTRS = ("color", "sex", "size")
EPOCH = datetime(1970, 1, 1)


# ---------------------------------------------------------------- lógica pura (tests sin torch)
def haversine_km(lat1, lon1, lat2, lon2):
    """Distancia en km sobre la esfera (R = 6371,0088 km); admite arrays (broadcast)."""
    p1, p2 = np.radians(lat1), np.radians(lat2)
    a = (
        np.sin((p2 - p1) / 2) ** 2
        + np.cos(p1) * np.cos(p2) * np.sin(np.radians(lon2 - lon1) / 2) ** 2
    )
    return 2 * 6371.0088 * np.arcsin(np.sqrt(np.clip(a, 0.0, 1.0)))


def geo_time_score(d_km, dt_days):
    """Parte no visual del híbrido: 0,2·exp(-d/2 km) + 0,1·exp(-|Δt|/14 días)."""
    return W_GEO * np.exp(-np.asarray(d_km) / GEO_KM) + W_TIME * np.exp(
        -np.abs(np.asarray(dt_days)) / TIME_DAYS
    )


def hybrid_score(cos, d_km, dt_days):
    return W_COS * np.asarray(cos) + geo_time_score(d_km, dt_days)


def parse_when(date: str, time: str, ampm: str = "") -> datetime:
    """CSV de Tulum: fecha `m/d/aa`, hora `H:MM` y columna AM/PM ("5:40" + PM = 17:40).

    Las horas >= 13 ya vienen en 24 h y se dejan; "12:xx AM" es 0:xx.
    """
    t = datetime.strptime(f"{date.strip()} {time.strip()}", "%m/%d/%y %H:%M")
    h, ap = t.hour, ampm.strip().upper()
    if ap == "PM" and h < 12:
        return t.replace(hour=h + 12)
    if ap == "AM" and h == 12:
        return t.replace(hour=0)
    return t


def valid_coords(lat: float, lon: float) -> bool:
    return LAT_RANGE[0] <= lat <= LAT_RANGE[1] and LON_RANGE[0] <= lon <= LON_RANGE[1]


def seconds(t: datetime) -> float:
    return (t - EPOCH).total_seconds()


def norm_attr(v: str) -> str:
    return v.strip().lower()


def build_items(photos: list[dict], exclude=NO_DOG_PHOTOS) -> tuple[list[dict], dict]:
    """Un ítem por (perro, día) con hasta 5 fotos repartidas por hora; solo `Total_Dogs` = 1.

    Cada ítem trae `query` = su primera foto por hora (todas las del día, no solo las 5), la
    `location` = media de las fotos del ítem y el tiempo medio. Orden fijo (perro, día).
    """
    by: dict[tuple[str, object], list[dict]] = {}
    stats = dict(no_dog_excluded=0, items_bad_geo=0, photos_bad_geo=0)
    bad_geo: set[tuple[str, object]] = set()
    for p in photos:
        if p["total"] != 1 or len(p["dogs"]) != 1:
            continue
        if p["path"].name in exclude:
            stats["no_dog_excluded"] += 1
            continue
        r = p["row"]
        t = parse_when(r["Date"], r["Time"], r["AM/PM"])
        key = (next(iter(p["dogs"])), t.date())
        if not valid_coords(float(r["Latitude"]), float(r["Longitude"])):
            # sin forma inequívoca de corregirla: el ítem sale de todos los rankings
            bad_geo.add(key)
            stats["photos_bad_geo"] += 1
            continue
        ph = dict(
            path=p["path"],
            t=seconds(t),
            lat=float(r["Latitude"]),
            lon=float(r["Longitude"]),
            attrs=tuple(norm_attr(r[c.capitalize()]) for c in ATTRS),
        )
        by.setdefault(key, []).append(ph)
    stats["items_bad_geo"] = len(bad_geo)
    for key in bad_geo:
        by.pop(key, None)
    items = []
    for (dog, day), ph in sorted(by.items(), key=lambda kv: (kv[0][0], kv[0][1])):
        ph.sort(key=lambda x: (x["t"], x["path"].name))
        keep = spaced(ph, GALLERY_MAX)
        items.append(
            dict(
                dog=dog,
                date=day,
                photos=keep,
                query=ph[0],
                lat=float(np.mean([x["lat"] for x in keep])),
                lon=float(np.mean([x["lon"] for x in keep])),
                t=float(np.mean([x["t"] for x in keep])),
            )
        )
    ids = {d: i for i, d in enumerate(sorted({it["dog"] for it in items}))}
    for it in items:
        it["dog_id"] = ids[it["dog"]]
    return items, stats


def query_indices(items: list[dict]) -> list[int]:
    """Ítems de perros con >= 2 días: cada uno es una consulta (su primera foto)."""
    days: dict[str, set] = {}
    for it in items:
        days.setdefault(it["dog"], set()).add(it["date"])
    return [i for i, it in enumerate(items) if len(days[it["dog"]]) >= 2]


def transform_key(sig: str, kind: str, boxes=(), fill=None) -> str:
    """Clave de cache de una foto transformada: foto + transformación (cajas y relleno).

    La foto completa, el recorte y el fondo nunca comparten clave aunque salgan de la misma foto.
    """
    b = ";".join(",".join(str(v) for v in box) for box in boxes) or "none"
    return f"{sig}|{kind}|{b}|{fill}"


def attribute_scores(q_attrs, g_attrs) -> np.ndarray:
    """(Q, G): cuántos de color, sexo y tamaño coinciden exactamente (0 a 3)."""
    q, g = np.asarray(q_attrs, dtype=object), np.asarray(g_attrs, dtype=object)
    return sum((q[:, None, j] == g[None, :, j]).astype(int) for j in range(q.shape[1]))


# ---------------------------------------------------------------- imágenes
def int_box(box) -> tuple[int, int, int, int]:
    return (math.floor(box[0]), math.floor(box[1]), math.ceil(box[2]), math.ceil(box[3]))


def make_jobs(photos: list[dict], dets: list, thr: float) -> tuple[dict[str, list[tuple]], int]:
    """Por entrada ('full', 'crop', 'background'): trabajos (ruta, tipo, cajas) y su clave.

    Sin caja de animal: el recorte y el fondo son la foto completa (se cuenta aparte).
    """
    jobs: dict[str, list[tuple]] = {k: [] for k in INPUTS}
    n_nobox = 0
    for p, d in zip(photos, dets, strict=True):
        size = open_rgb(p["path"]).size
        c = choose_dog(only(d, ANIMALS), thr, size)
        n_nobox += c is None
        crop = (int_box(c.main),) if c else ()
        bg = tuple(int_box(expand_box(b, size)) for b in c.boxes) if c else ()
        sig = file_sig(p["path"])
        jobs["full"].append((p["path"], "full", (), transform_key(sig, "full")))
        jobs["crop"].append((p["path"], "crop", crop, transform_key(sig, "crop", crop)))
        jobs["background"].append(
            (p["path"], "bg", bg, transform_key(sig, "bg", bg, fill="photo-mean-rgb"))
        )
        # letterbox: la imagen entera (foto o recorte) en un cuadrado con su color medio
        jobs["full_letterbox"].append(
            (p["path"], "full_lb", (), transform_key(sig, "full_lb", (), fill="square-mean-rgb"))
        )
        jobs["crop_letterbox"].append(
            (
                p["path"],
                "crop_lb",
                crop,
                transform_key(sig, "crop_lb", crop, fill="square-mean-rgb"),
            )
        )
    return jobs, n_nobox


def letterbox(img):
    """Cuadrado del lado mayor con la imagen centrada y relleno de su color medio."""
    from PIL import Image, ImageStat

    side = max(img.size)
    mean = tuple(int(round(v)) for v in ImageStat.Stat(img).mean)
    out = Image.new("RGB", (side, side), mean)
    out.paste(img, ((side - img.width) // 2, (side - img.height) // 2))
    return out


def render(job):
    """Imagen RGB (orientación EXIF) de un trabajo: foto, recorte o fondo con cajas rellenas."""
    path, kind, boxes, _key = job
    img = open_rgb(path)
    if kind in ("crop", "crop_lb") and boxes:
        img = img.crop(boxes[0])
    if kind in ("full_lb", "crop_lb"):
        return letterbox(img)
    if kind == "crop":
        return img
    if kind == "bg" and boxes:
        from PIL import ImageDraw, ImageStat

        mean = tuple(int(round(v)) for v in ImageStat.Stat(img).mean)
        draw = ImageDraw.Draw(img)
        for x0, y0, x1, y1 in boxes:
            draw.rectangle((x0, y0, x1 - 1, y1 - 1), fill=mean)
    return img


# ---------------------------------------------------------------- evaluación
def rank_hits(res, k):
    return (res.pair_rank <= k).astype(float)


def diff_block(ra, rb, dogs) -> dict:
    return {
        f"recall@{k}": dict(
            zip(
                ("diff", "ci95_lo", "ci95_hi"),
                (
                    round(v, 4)
                    for v in em.paired_bootstrap_diff(
                        rank_hits(ra, k), rank_hits(rb, k), dogs, N_BOOT, SEED
                    )
                ),
                strict=True,
            )
        )
        for k in (1, 10)
    }


def short(res, mask=None):
    return summary_short(em.summarize(res, KS, mask=mask, n_boot=N_BOOT, seed=SEED))


def run_model(name, items, qidx, jobs, cache_dir):
    """Puntajes (Q, G) de la fase 2 con un modelo, por entrada visual."""
    flat = [p for it in items for p in it["photos"]]
    slices, pos = [], 0
    for it in items:
        slices.append((pos, pos + len(it["photos"])))
        pos += len(it["photos"])
    first = [s[0] for s in slices]
    cos = {}
    meta = {}
    for inp in INPUTS:
        js = jobs[inp]
        emb, meta = embed_all(name, js, cache_dir, keys=[j[3] for j in js], load=render, lat=False)
        assert len(emb) == len(flat)
        cos[inp] = (item_scores(emb[[first[i] for i in qidx]], emb, slices), emb)
    return cos, meta


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tulum", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--models", default=",".join(MODELS))
    ap.add_argument("--cache", type=Path, default=Path("~/.cache/clarita-bench").expanduser())
    ap.add_argument("--montage", type=Path, help="carpeta (fuera del repo) para la revisión a ojo")
    a = ap.parse_args()

    photos_all = load_tulum(a.tulum.expanduser())
    items, geo_stats = build_items(photos_all)
    qidx = query_indices(items)
    flat = [p for it in items for p in it["photos"]]
    # el detector se corre sobre todas las fotos del ítem (la consulta es la primera, ya incluida)
    assert all(it["query"] == it["photos"][0] for it in items)  # spaced() conserva la primera
    thr = json.loads(DETECTOR_JSON.read_text())["detectors"][DETECTOR]["modes"]["animal"][
        "threshold"
    ]
    det = Detector(DETECTOR)
    dets = detect_all(det, [p["path"] for p in flat], a.cache)
    jobs, n_nobox = make_jobs(flat, dets, thr)

    q_dog = np.array([items[i]["dog_id"] for i in qidx])
    g_dog = np.array([it["dog_id"] for it in items])
    q_self = np.array(qidx)
    qp = [items[i]["query"] for i in qidx]
    q_lat, q_lon, q_t = (np.array([p[k] for p in qp]) for k in ("lat", "lon", "t"))
    g_lat, g_lon, g_t = (np.array([it[k] for it in items]) for k in ("lat", "lon", "t"))
    d_km = haversine_km(q_lat[:, None], q_lon[:, None], g_lat[None, :], g_lon[None, :])
    dt_days = np.abs(q_t[:, None] - g_t[None, :]) / 86400.0
    geo = geo_time_score(d_km, dt_days)
    attr = attribute_scores([p["attrs"] for p in qp], [it["photos"][0]["attrs"] for it in items])

    def ev(scores):
        return em.evaluate_pairs(scores, q_dog, g_dog, q_self)

    r_geo, r_attr = ev(geo), ev(attr.astype(float))
    far = d_km[r_geo.pair_query, r_geo.pair_pos] > FAR_KM
    far_dogs = int(len(np.unique(r_geo.pair_dog[far])))
    n_dogs_pairs = int(len(np.unique(r_geo.pair_dog)))

    out = {
        "protocol": "docs/plan-benchmark-preliminar.md (Fase 2 — Tulum, Fase 2 — ajustes)",
        "bootstrap": {"n": N_BOOT, "seed": SEED},
        "hybrid_weights": {
            "cos": W_COS,
            "geo": W_GEO,
            "time": W_TIME,
            "km": GEO_KM,
            "days": TIME_DAYS,
        },
        "detector": {"name": DETECTOR, "mode": "animal", "threshold": thr},
        "data": {
            "photos_with_csv_row": len(photos_all),
            "single_dog_photos_in_items": len(flat),
            "items_gallery": len(items),
            "dogs_gallery": len({it["dog"] for it in items}),
            "photos_per_item_max": GALLERY_MAX,
            "queries": len(qidx),
            "dogs_with_2plus_days": len(np.unique(q_dog)),
            "pairs": int(len(r_geo.pair_rank)),
            "pair_dogs": n_dogs_pairs,
            "photos_without_animal_box": int(n_nobox),
            "excluded_no_dog_photos": geo_stats["no_dog_excluded"],
            "items_dropped_bad_coordinates": geo_stats["items_bad_geo"],
            "photos_bad_coordinates": geo_stats["photos_bad_geo"],
            "pairs_over_200m": int(far.sum()),
            "dogs_over_200m": far_dogs,
            "median_pair_distance_km": round(
                float(np.median(d_km[r_geo.pair_query, r_geo.pair_pos])), 3
            ),
        },
        "no_photo": {"geo_time_only": short(r_geo)},
        "attributes_optimistic_ceiling": short(r_attr),
        "models": {},
        "paired_diff": {},
        "over_200m_exploratory": None,
    }
    if far_dogs >= MIN_DOGS_FAR:
        out["over_200m_exploratory"] = {"geo_time_only": short(r_geo, far)}
    ras, extra = {}, {}
    for name in a.models.split(","):
        cos, meta = run_model(name, items, qidx, jobs, a.cache)
        res = {"embedding_dim": int(cos["full"][1].shape[1]), **meta}
        res["licence"] = MODELS[name]["licence"]
        rr = {}
        for inp in INPUTS:
            rr[f"visual_{inp}"] = ev(cos[inp][0])
        for inp in ("crop", "full"):
            rr[f"hybrid_{inp}"] = ev(hybrid_score(cos[inp][0], d_km, dt_days))
        res.update({k: short(v) for k, v in rr.items()})
        if far_dogs >= MIN_DOGS_FAR:
            out["over_200m_exploratory"][name] = {k: short(v, far) for k, v in rr.items()}
        ras[name], extra[name] = rr, cos
        print(
            name,
            {
                k: round(v["recall@10"]["macro"], 3)
                for k, v in res.items()
                if isinstance(v, dict) and "n_pairs" in v
            },
            flush=True,
        )
        out["models"][name] = res
    # los pares dependen solo de la estructura de perros/días: iguales en todo puntaje
    for rr in ras.values():
        for v in rr.values():
            assert (v.pair_query == r_geo.pair_query).all() and (v.pair_pos == r_geo.pair_pos).all()
    pd_ = out["paired_diff"]
    dogs = r_geo.pair_dog
    for name, rr in ras.items():
        pd_[name] = {
            "crop_minus_full": diff_block(rr["visual_crop"], rr["visual_full"], dogs),
            "hybrid_crop_minus_crop": diff_block(rr["hybrid_crop"], rr["visual_crop"], dogs),
            "crop_letterbox_minus_full_letterbox": diff_block(
                rr["visual_crop_letterbox"], rr["visual_full_letterbox"], dogs
            ),
            "crop_minus_background": diff_block(rr["visual_crop"], rr["visual_background"], dogs),
            "hybrid_crop_minus_geo_only": diff_block(rr["hybrid_crop"], r_geo, dogs),
            "hybrid_full_minus_hybrid_crop": diff_block(rr["hybrid_full"], rr["hybrid_crop"], dogs),
        }
    if "dinov2-s14" in ras:
        out["paired_diff_dinov2_minus_others_crop"] = {
            n: diff_block(ras["dinov2-s14"]["visual_crop"], rr["visual_crop"], dogs)
            for n, rr in ras.items()
            if n != "dinov2-s14"
        }
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    if a.montage and "dinov2-s14" in ras:
        make_montage(
            a.montage,
            items,
            qidx,
            jobs,
            ras["dinov2-s14"]["visual_crop"],
            extra["dinov2-s14"]["crop"],
        )


def make_montage(out: Path, items, qidx, jobs, res, crop_cos):
    g_dog = np.array([it["dog_id"] for it in items])
    """4 aciertos y 4 fallos de DINOv2 con recorte (consulta, positivo, primero) y 4 fondos."""
    from bench.run_detector import montage

    out.mkdir(parents=True, exist_ok=True)
    scores, emb = crop_cos
    flat_start = np.cumsum([0] + [len(it["photos"]) for it in items])
    rng = np.random.default_rng(SEED)

    def best_photo(q_photo_idx, item_i):
        s = emb[flat_start[item_i] : flat_start[item_i + 1]] @ emb[q_photo_idx]
        return int(flat_start[item_i] + np.argmax(s))

    tiles = []
    for ok, label in ((True, "OK"), (False, "FALLO")):
        cand = np.flatnonzero((res.pair_rank == 1) if ok else (res.pair_rank > 1))
        picks, seen = [], set()
        for j in rng.permutation(cand):
            if res.pair_dog[j] not in seen:
                seen.add(res.pair_dog[j])
                picks.append(j)
            if len(picks) == 4:
                break
        for j in picks:
            qi, pi = res.pair_query[j], res.pair_pos[j]
            qitem = qidx[qi]
            row = scores[qi].copy()
            row[g_dog == g_dog[qitem]] = -np.inf  # su propio ítem y los demás ítems del perro
            top = int(np.argmax(row))
            qpi = int(flat_start[qitem])  # su primera foto = la consulta
            for what, idx in (
                (f"{label} Q dog{items[qitem]['dog_id']}", qpi),
                (f"POS rank={res.pair_rank[j]}", best_photo(qpi, pi)),
                (f"TOP1 dog{items[top]['dog_id']}", best_photo(qpi, top)),
            ):
                tiles.append((render(jobs["crop"][idx]), what))
    montage(tiles, 3, 300, out / "dinov2-crop-ok-fail.jpg")
    bg = []
    for idx in rng.choice(len(jobs["full"]), 4, replace=False):
        bg += [(render(jobs["full"][idx]), f"full {idx}"), (render(jobs["background"][idx]), "bg")]
    montage(bg, 4, 400, out / "background.jpg")
    print(f"montajes en {out}")


if __name__ == "__main__":
    main()
