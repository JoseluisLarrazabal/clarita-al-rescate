"""Benchmark preliminar de embeddings (CLA-27). Protocolo: docs/plan-benchmark-preliminar.md.

Uso (desde services/vision):
    uv run --group bench python -m bench.run_benchmark \
        --sibetan ~/datasets/clarita-proxy/sibetan/Sibetan \
        --ytbb ~/datasets/clarita-proxy/ytbb/YT-BB-Dog/test \
        --out bench/results/preliminar-sibetan.json

Las imágenes, embeddings y pesos viven fuera del repo (cache en ~/.cache/clarita-bench).
"""

import argparse
import json
import os
import re
import statistics
import time
from pathlib import Path

import numpy as np

from app import eval_metrics as em

KS = (1, 5, 10)
N_BOOT = 2000
SEED = 0
GALLERY_MAX = 5
# Noche = brillo medio (gris 0-255) < 65. Fijado ANTES de ver el Recall: el histograma del brillo
# por foto de las 1.755 fotos de Sibetan es bimodal (pico 40-50, valle 60-70, pico 90-150).
NIGHT_BRIGHTNESS = 65.0
SUBSET_SEEDS = range(20)
SUBSET_SIZES = (50, 100)
BATCH = 4

# Licencias leídas de las fichas de modelo (2026-12-10). Ver docs/ml/benchmark-preliminar.md.
MODELS = {
    "random": dict(licence="n/a (referencia)"),
    "hsv": dict(licence="n/a (referencia)"),
    "dinov2-s14": dict(
        hf="timm/vit_small_patch14_dinov2.lvd142m",
        licence=(
            "Apache-2.0 (README de facebookresearch/dinov2, sección License); "
            "el pretrained_cfg de timm dice cc-by-nc-4.0"
        ),
    ),
    "megadescriptor-t224": dict(
        hf="BVRA/MegaDescriptor-T-224",
        licence="ficha HF: license: cc-by-nc-4.0 (no comercial); pretrained_cfg de timm dice mit",
    ),
    "megadescriptor-l384": dict(
        hf="BVRA/MegaDescriptor-L-384",
        licence="ficha HF: license: cc-by-nc-4.0 (no comercial); pretrained_cfg de timm dice mit",
    ),
    "clip-b32": dict(
        hf="timm/vit_base_patch32_clip_224.openai",
        licence="ficha HF (timm): license: apache-2.0; repo OpenAI/CLIP: MIT",
    ),
}


# ---------------------------------------------------------------- datos
def natural_key(p: Path):
    return [int(t) if t.isdigit() else t for t in re.split(r"(\d+)", p.name)]


def spaced(files: list[Path], n: int) -> list[Path]:
    """Hasta n fotos repartidas de forma pareja (índices redondeados de linspace, sin repetir)."""
    if len(files) <= n:
        return files
    return [files[i] for i in np.unique(np.round(np.linspace(0, len(files) - 1, n)).astype(int))]


def load_items(sibetan: Path, ytbb: Path):
    gt = json.loads((sibetan / "gt_sibetan.json").read_text())
    sib = []
    for dog_i, (_dog, passes) in enumerate(gt.items()):
        for p in passes:
            files = sorted((sibetan / str(p)).glob("*.jpg"), key=natural_key)
            cams = {m.group() for f in files if (m := re.search(r"C\d+", f.name))}
            if len(cams) != 1:
                raise ValueError(f"pasada {p}: cámaras {cams}")
            sib.append(
                dict(
                    id=f"sibetan/{p}",
                    dog=dog_i,
                    cam=cams.pop(),
                    files=spaced(files, GALLERY_MAX),
                    query=files[len(files) // 2],
                )
            )
    yt = []
    for j, d in enumerate(sorted(p for p in ytbb.iterdir() if p.is_dir())):
        files = sorted(d.glob("*.jpg"), key=natural_key)
        yt.append(dict(id=f"ytbb/{d.name}", dog=-1 - j, cam=None, files=spaced(files, GALLERY_MAX)))
    return sib, yt


def open_rgb(path: Path):
    from PIL import Image

    with Image.open(path) as im:
        return im.convert("RGB")


def brightness(path: Path) -> float:
    from PIL import Image

    with Image.open(path) as im:
        return float(np.asarray(im.convert("L"), dtype=np.float64).mean())


# ---------------------------------------------------------------- modelos
def build_model(name: str):
    """Devuelve (preprocess, forward: batch -> np.ndarray, identidad para la cache)."""
    import torch

    if name == "hsv":
        from PIL import Image

        def hsv_hist(im):
            a = np.asarray(im.convert("HSV").resize((64, 64), Image.BILINEAR))
            idx = (a[..., 0] // 32) * 16 + (a[..., 1] // 64) * 4 + (a[..., 2] // 64)
            return np.bincount(idx.ravel().astype(int), minlength=128).astype(np.float32)

        return hsv_hist, lambda xs: np.stack(xs), "hsv-8x4x4-resize64-bilinear-v1"

    import torchvision.transforms as T

    if name in ("megadescriptor-t224", "megadescriptor-l384"):
        import timm

        size = 224 if name.endswith("t224") else 384
        net = timm.create_model(f"hf-hub:{MODELS[name]['hf']}", pretrained=True).eval()
        pre = T.Compose([T.Resize((size, size)), T.ToTensor(), T.Normalize([0.5] * 3, [0.5] * 3)])
    elif name == "dinov2-s14":
        import timm

        net = timm.create_model(MODELS[name]["hf"].replace("timm/", ""), pretrained=True,
                                num_classes=0, img_size=224).eval()  # fmt: skip
        pre = T.Compose(
            [
                T.Resize(256, interpolation=T.InterpolationMode.BICUBIC),
                T.CenterCrop(224),
                T.ToTensor(),
                T.Normalize((0.485, 0.456, 0.406), (0.229, 0.224, 0.225)),
            ]
        )
    elif name == "clip-b32":
        import open_clip

        clip, _, pre = open_clip.create_model_and_transforms(f"hf-hub:{MODELS[name]['hf']}")
        clip.eval()

        class Img(torch.nn.Module):
            def forward(self, x):
                return clip.encode_image(x)

        net = Img()
    else:
        raise ValueError(name)

    def fwd(xs):
        with torch.inference_mode():
            return net(torch.stack(xs)).float().numpy()

    return pre, fwd, f"{MODELS[name]['hf']}@{weights_revision(MODELS[name]['hf'])}|{pre!r}"


def weights_revision(repo: str) -> str:
    """Commit del snapshot de HF (el directorio de la cache local se llama como el commit)."""
    from huggingface_hub import hf_hub_download

    return Path(hf_hub_download(repo, "config.json")).parent.name


def latency(pre, fwd, img, runs=50, warmup=5) -> float:
    for _ in range(warmup):
        fwd([pre(img)])
    ts = []
    for _ in range(runs):
        t = time.perf_counter()
        fwd([pre(img)])
        ts.append(time.perf_counter() - t)
    return statistics.median(ts) * 1000


def file_sig(path: Path) -> str:
    """Clave de cache de una foto: ruta absoluta + tamaño + mtime_ns (si cambia, se recalcula)."""
    st = path.resolve().stat()
    return f"{path.resolve()}|{st.st_size}|{st.st_mtime_ns}"


def cache_load(f: Path, identity: str) -> dict:
    """Entradas de la cache; vacía si falta o si modelo/pesos/preproceso son otros."""
    if not f.exists():
        return {}
    with np.load(f, allow_pickle=False) as z:
        if str(z["identity"]) != identity:
            return {}
        return dict(zip(z["keys"].tolist(), z["emb"], strict=True))


def cache_save(f: Path, identity: str, have: dict) -> None:
    # shortcut: sin lock, un solo proceso a la vez
    tmp = f.with_suffix(".tmp.npz")  # escritura atómica: una interrupción no corrompe la cache
    np.savez(tmp, identity=identity, keys=np.array(list(have)), emb=np.stack(list(have.values())))
    os.replace(tmp, f)


def embed_all(name: str, paths: list, cache_dir: Path, keys=None, load=open_rgb, lat=True):
    """Embeddings L2-normalizados por foto, con cache por modelo fuera del repo.

    Por defecto `paths` son archivos y la clave es `file_sig`. La fase 2 (Tulum) pasa trabajos
    (foto + transformación), sus `keys` (que incluyen la transformación) y su `load`.
    """
    if name == "random":
        v = np.random.default_rng(SEED).normal(size=(len(paths), 64)).astype(np.float32)
        return v / np.linalg.norm(v, axis=1, keepdims=True), {}
    cache_dir.mkdir(parents=True, exist_ok=True)
    f = cache_dir / f"{name}.npz"
    pre, fwd, identity = build_model(name)
    have = cache_load(f, identity)
    meta = {}
    keys = [file_sig(p) for p in paths] if keys is None else keys
    todo = [i for i, k in enumerate(keys) if k not in have]
    print(f"[{name}] {len(keys) - len(todo)} en cache, {len(todo)} por calcular", flush=True)
    for s in range(0, len(todo), BATCH):
        chunk = todo[s : s + BATCH]
        out = fwd([pre(load(paths[i])) for i in chunk])
        if not np.isfinite(np.asarray(out, dtype=np.float64)).all():
            files = [str(paths[i]) for i in chunk]
            raise ValueError(f"embeddings no finitos: modelo {name}, archivos {files}")
        for i, e in zip(chunk, out, strict=True):
            have[keys[i]] = e
        if (s // BATCH) % 50 == 0:
            print(f"  {s + len(chunk)}/{len(todo)}", flush=True)
        if (s // BATCH) % 100 == 99:
            cache_save(f, identity, have)
    if todo:
        cache_save(f, identity, have)
    if name != "hsv":
        import torch

        meta["threads"] = torch.get_num_threads()
    if lat:
        meta["latency_ms"] = latency(pre, fwd, load(paths[0]))
    emb = np.stack([have[k] for k in keys]).astype(np.float64)
    return emb / np.maximum(np.linalg.norm(emb, axis=1, keepdims=True), 1e-12), meta


# ---------------------------------------------------------------- evaluación
def item_scores(q_emb, g_emb, g_slices):
    """Máximo coseno entre cada consulta y las fotos de cada ítem."""
    sim = q_emb @ g_emb.T
    return np.stack([sim[:, a:b].max(axis=1) for a, b in g_slices], axis=1)


def summary_short(s: dict) -> dict:
    return {
        "n_pairs": s["n_pairs"],
        "n_dogs": s["n_dogs"],
        **{
            f"recall@{k}": {
                **{x: round(s[f"recall@{k}"][x], 4) for x in ("macro", "micro", "chance")},
                "ci95": [round(v, 4) for v in s[f"recall@{k}"]["ci95"]],
            }
            for k in KS
        },
        **({"mAP": {"macro": round(s["mAP"]["macro"], 4), "micro": round(s["mAP"]["micro"], 4),
                    "ci95": [round(v, 4) for v in s["mAP"]["ci95"]]}} if "mAP" in s else {}),
    }  # fmt: skip


def run_model(name, sib, yt, bright, cache_dir):
    items = sib + yt
    paths = []
    for it in items:
        for f in it["files"]:
            paths.append(f)
    for it in sib:
        paths.append(it["query"])
    emb, meta = embed_all(name, paths, cache_dir)
    pos, g_slices = 0, []
    for it in items:
        g_slices.append((pos, pos + len(it["files"])))
        pos += len(it["files"])
    g_emb, q_emb = emb[:pos], emb[pos:]
    n_s = len(sib)
    scores_all = item_scores(q_emb, g_emb, g_slices)  # (223, 223 + 723)
    q_dog = np.array([it["dog"] for it in sib])
    g_dog = np.array([it["dog"] for it in items])
    q_self = np.arange(n_s)  # la pasada de la consulta SIEMPRE se excluye de la galería

    res = {"embedding_dim": int(emb.shape[1]), **meta, "licence": MODELS[name]["licence"]}
    ra = em.evaluate_pairs(scores_all[:, :n_s], q_dog, g_dog[:n_s], q_self)
    rb = em.evaluate_pairs(scores_all, q_dog, g_dog, q_self)
    res["gallery_a_sibetan"] = summary_short(em.summarize(ra, KS, n_boot=N_BOOT, seed=SEED))
    res["gallery_b_sibetan_ytbb"] = summary_short(em.summarize(rb, KS, n_boot=N_BOOT, seed=SEED))

    # (c) por consulta, n negativos al azar (de Sibetan de otros perros + YT-BB); 20 semillas
    for n in SUBSET_SIZES:
        vals = {f"recall@{k}": [] for k in KS} | {"mAP": []}
        for seed in SUBSET_SEEDS:
            rng = np.random.default_rng(1000 + seed)
            drop = np.zeros_like(scores_all, dtype=bool)
            for i in range(n_s):
                neg = np.flatnonzero((g_dog != q_dog[i]) & (np.arange(len(items)) != i))
                drop[i, neg] = True
                drop[i, rng.choice(neg, size=n, replace=False)] = False
            rc = em.evaluate_pairs(scores_all, q_dog, g_dog, q_self, drop=drop)
            for k in KS:
                vals[f"recall@{k}"].append(em.recall_at_k(rc, k))
            vals["mAP"].append(em.map_all_positives(rc))
        res[f"gallery_c_subset{n}"] = {
            "seeds": len(SUBSET_SEEDS),
            "chance_recall@10": round(em.chance_recall(rc, 10), 4),
            **{
                k: {
                    "mean": round(float(np.mean(v)), 4),
                    "sd_across_seeds": round(float(np.std(v)), 4),
                }
                for k, v in vals.items()
            },
        }

    # (d) EXPLORATORIO, no estaba en el plan: solo candidatos de la cámara de la consulta
    cam_all = np.array([it["cam"] for it in sib])
    drop_d = cam_all[None, :] != cam_all[:, None]
    rd = em.evaluate_pairs(scores_all[:, :n_s], q_dog, g_dog[:n_s], q_self, drop=drop_d)
    res["gallery_d_same_camera_exploratory"] = summary_short(
        em.summarize(rd, KS, mask=np.ones(len(rd.pair_rank), dtype=bool), n_boot=N_BOOT, seed=SEED)
    )

    # Desgloses sobre la galería (a), por par (consulta, positivo)
    q_night = np.array([bright[it["query"]] < NIGHT_BRIGHTNESS for it in sib])
    g_night = np.array([np.mean([bright[f] for f in it["files"]]) < NIGHT_BRIGHTNESS for it in sib])
    cam = np.array([it["cam"] for it in sib])
    qn, gn = q_night[ra.pair_query], g_night[ra.pair_pos]
    same = cam[ra.pair_query] == cam[ra.pair_pos]
    cells = {
        "query_day__pos_day": ~qn & ~gn,
        "query_night__pos_night": qn & gn,
        "query_day__pos_night": ~qn & gn,
        "query_night__pos_day": qn & ~gn,
        "same_camera": same,
        "different_camera": ~same,
    }
    res["breakdowns_gallery_a"] = {
        c: summary_short(em.summarize(ra, KS, mask=m, n_boot=N_BOOT, seed=SEED)) if m.any()
        else {"n_pairs": 0, "n_dogs": 0}
        for c, m in cells.items()
    }  # fmt: skip
    return res, ra


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sibetan", type=Path, required=True)
    ap.add_argument("--ytbb", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--models", default=",".join(MODELS))
    ap.add_argument("--cache", type=Path, default=Path("~/.cache/clarita-bench").expanduser())
    a = ap.parse_args()

    sib, yt = load_items(a.sibetan.expanduser(), a.ytbb.expanduser())
    bright = {f: brightness(f) for it in sib for f in [*it["files"], it["query"]]}
    out = {
        "protocol": "docs/plan-benchmark-preliminar.md",
        "night_brightness_threshold": NIGHT_BRIGHTNESS,
        "bootstrap": {"n": N_BOOT, "seed": SEED},
        "data": {
            "sibetan_items": len(sib),
            "sibetan_dogs": len({i["dog"] for i in sib}),
            "ytbb_items": len(yt),
            "gallery_max_images": GALLERY_MAX,
            "queries_with_positive": None,
        },
        "models": {},
    }
    ras = {}
    for name in a.models.split(","):
        res, ra = run_model(name, sib, yt, bright, a.cache)
        ras[name] = ra
        out["data"]["queries_with_positive"] = int(len(ra.query_index))
        out["models"][name] = res
        s = res["gallery_a_sibetan"]
        print(
            name, {k: s[f"recall@{k}"]["macro"] for k in KS}, "mAP", s["mAP"]["macro"], flush=True
        )
    if "dinov2-s14" in ras:  # bootstrap pareado sobre perros, galería (a): DINOv2 - otro modelo
        ref = ras["dinov2-s14"]
        out["paired_diff_dinov2_minus"] = {
            n: {
                f"recall@{k}": dict(
                    zip(
                        ("diff", "ci95_lo", "ci95_hi"),
                        (
                            round(v, 4)
                            for v in em.paired_bootstrap_diff(
                                (ref.pair_rank <= k).astype(float),
                                (r.pair_rank <= k).astype(float),
                                ref.pair_dog,
                                N_BOOT,
                                SEED,
                            )
                        ),
                        strict=True,
                    )
                )
                for k in (1, 10)
            }
            for n, r in ras.items()
            if n != "dinov2-s14"
        }
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
