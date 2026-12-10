"""Métricas de ranking del benchmark (docs/plan-benchmark-preliminar.md, CLA-25). Solo numpy.

Convenciones:
- Etiquetas de perro: enteros >= 0 son perros con identidad; negativos son distractores
  (nunca son positivos de nadie).
- Empates: pesimista. Todo ítem con puntaje igual al positivo cuenta como si estuviera por
  delante. Puntajes constantes dan rango = N (Recall 0 para k < N), nunca 1.
- Un solo positivo: para el par (consulta, positivo) se quitan de la galería la propia pasada
  de la consulta y las demás pasadas positivas del perro.
"""

from dataclasses import dataclass

import numpy as np

DEFAULT_KS = (1, 5, 10)


@dataclass
class PairResults:
    """Una fila por par (consulta, positivo), y una por consulta para el AP."""

    pair_query: np.ndarray  # índice de consulta
    pair_pos: np.ndarray  # índice de galería del positivo
    pair_dog: np.ndarray
    pair_rank: np.ndarray  # rango 1-based con un solo positivo y empates pesimistas
    pair_ncand: np.ndarray  # candidatos = negativos restantes + 1 (para el valor de azar)
    query_dog: np.ndarray  # perro de cada consulta con >= 1 positivo
    query_ap: np.ndarray  # AP con todos los positivos
    query_index: np.ndarray  # índice de consulta de cada AP


def _average_precision(scores: np.ndarray, is_pos: np.ndarray) -> float:
    # Orden descendente; en empates los negativos van primero (pesimista).
    order = np.lexsort((is_pos.astype(int), -scores))
    hits = is_pos[order]
    precision = np.cumsum(hits) / np.arange(1, len(hits) + 1)
    return float(precision[hits].mean())


def evaluate_pairs(
    scores: np.ndarray,
    q_dog: np.ndarray,
    g_dog: np.ndarray,
    q_self: np.ndarray,
    drop: np.ndarray | None = None,
) -> PairResults:
    """scores (Q, G); q_self[i] = índice de galería de la pasada de la consulta i (-1 si no está).

    drop (Q, G) opcional: ítems quitados de la galería de cada consulta (submuestras de
    distractores). No debe quitar positivos.
    """
    scores = np.asarray(scores, dtype=np.float64)
    if not np.isfinite(scores).all():
        raise ValueError("puntajes no finitos")
    q_dog, g_dog, q_self = map(np.asarray, (q_dog, g_dog, q_self))
    if scores.shape != (len(q_dog), len(g_dog)) or len(q_self) != len(q_dog):
        raise ValueError("formas inconsistentes")
    n_g = scores.shape[1]
    pq, pp, pd, pr, pn, qd, qa, qi = [], [], [], [], [], [], [], []
    for i in range(len(q_dog)):
        keep = np.ones(n_g, dtype=bool)
        if q_self[i] >= 0:
            keep[q_self[i]] = False
        if drop is not None:
            keep &= ~drop[i]
        pos = keep & (g_dog == q_dog[i]) & (q_dog[i] >= 0)
        if not pos.any():
            continue
        neg_scores = scores[i][keep & ~pos]
        for p in np.flatnonzero(pos):
            pq.append(i)
            pp.append(p)
            pd.append(q_dog[i])
            pr.append(1 + int((neg_scores >= scores[i, p]).sum()))
            pn.append(len(neg_scores) + 1)
        qi.append(i)
        qd.append(q_dog[i])
        qa.append(_average_precision(scores[i][keep], pos[keep]))
    a = np.array
    return PairResults(a(pq), a(pp), a(pd), a(pr), a(pn), a(qd), a(qa), a(qi))


def macro_mean(values: np.ndarray, dogs: np.ndarray) -> float:
    """Media de las medias por perro: un perro con muchas pasadas no domina."""
    return float(np.mean([values[dogs == d].mean() for d in np.unique(dogs)]))


def recall_at_k(res: PairResults, k: int, mask: np.ndarray | None = None, macro: bool = True):
    hit = (res.pair_rank <= k).astype(float)
    dogs = res.pair_dog
    if mask is not None:
        hit, dogs = hit[mask], dogs[mask]
    return macro_mean(hit, dogs) if macro else float(hit.mean())


def map_all_positives(res: PairResults, macro: bool = True) -> float:
    return macro_mean(res.query_ap, res.query_dog) if macro else float(res.query_ap.mean())


def chance_recall(res: PairResults, k: int, mask: np.ndarray | None = None) -> float:
    """Valor teórico con puntajes al azar: rango uniforme en 1..n, P(rango<=k) = min(k,n)/n."""
    n = res.pair_ncand if mask is None else res.pair_ncand[mask]
    d = res.pair_dog if mask is None else res.pair_dog[mask]
    return macro_mean(np.minimum(k, n) / n, d)


def bootstrap_ci(
    values: np.ndarray,
    dogs: np.ndarray,
    n_boot: int = 2000,
    seed: int = 0,
    alpha: float = 0.05,
) -> tuple[float, float]:
    """IC por percentiles remuestreando perros con reemplazo (cada perro pesa igual)."""
    per_dog = np.array([values[dogs == d].mean() for d in np.unique(dogs)])
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, len(per_dog), size=(n_boot, len(per_dog)))
    means = per_dog[idx].mean(axis=1)
    lo, hi = np.percentile(means, [100 * alpha / 2, 100 * (1 - alpha / 2)])
    return float(lo), float(hi)


def paired_bootstrap_diff(
    a: np.ndarray, b: np.ndarray, dogs: np.ndarray, n_boot: int = 2000, seed: int = 0
) -> tuple[float, float, float]:
    """Diferencia macro media(a) - media(b) por par, con IC 95 % remuestreando los MISMOS perros."""
    ud = np.unique(dogs)
    d = np.array([a[dogs == x].mean() - b[dogs == x].mean() for x in ud])
    idx = np.random.default_rng(seed).integers(0, len(d), size=(n_boot, len(d)))
    lo, hi = np.percentile(d[idx].mean(axis=1), [2.5, 97.5])
    return float(d.mean()), float(lo), float(hi)


def summarize(
    res: PairResults,
    ks: tuple[int, ...] = DEFAULT_KS,
    mask: np.ndarray | None = None,
    n_boot: int = 2000,
    seed: int = 0,
) -> dict:
    """Recall@k macro (con IC) y micro, más mAP (sobre todas las consultas; no admite mask)."""
    m = np.ones(len(res.pair_rank), dtype=bool) if mask is None else mask
    out: dict = {"n_pairs": int(m.sum()), "n_dogs": int(len(np.unique(res.pair_dog[m])))}
    for k in ks:
        hit = (res.pair_rank[m] <= k).astype(float)
        lo, hi = bootstrap_ci(hit, res.pair_dog[m], n_boot, seed)
        out[f"recall@{k}"] = {
            "macro": macro_mean(hit, res.pair_dog[m]),
            "micro": float(hit.mean()),
            "ci95": [lo, hi],
            "chance": chance_recall(res, k, m),
        }
    if mask is None:
        lo, hi = bootstrap_ci(res.query_ap, res.query_dog, n_boot, seed)
        out["mAP"] = {
            "macro": map_all_positives(res),
            "micro": map_all_positives(res, macro=False),
            "ci95": [lo, hi],
        }
    return out
