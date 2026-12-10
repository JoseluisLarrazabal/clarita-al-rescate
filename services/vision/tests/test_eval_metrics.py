import numpy as np
import pytest

from app import eval_metrics as m

# Galería de 5: dogs [0, 0, 0, -1, -2]; la consulta es la pasada 0 (self=0) del perro 0.
G_DOG = np.array([0, 0, 0, -1, -2])


def run(row, g_dog=G_DOG):
    return m.evaluate_pairs(np.array([row]), [0], g_dog, [0])


def test_perfect_ranking():
    r = run([9, 0.9, 0.8, 0.2, 0.1])
    assert list(r.pair_rank) == [1, 1]
    assert m.recall_at_k(r, 1) == 1.0
    assert m.map_all_positives(r) == 1.0


def test_worst_ranking():
    # positivos por debajo de los 2 negativos: rango 3 en cada par (el otro positivo se quita)
    r = run([9, 0.1, 0.05, 0.5, 0.6])
    assert list(r.pair_rank) == [3, 3]
    assert m.recall_at_k(r, 1) == 0.0
    assert m.recall_at_k(r, 2) == 0.0
    assert m.recall_at_k(r, 3) == 1.0
    # AP: orden neg, neg, pos, pos -> precisiones 1/3 y 2/4
    assert m.map_all_positives(r) == pytest.approx((1 / 3 + 2 / 4) / 2)


def test_single_positive_removes_other_positives():
    # el positivo 2 (0.8) supera al 1 (0.1), pero con un solo positivo no cuenta como rival
    r = run([9, 0.1, 0.8, 0.5, 0.2])
    assert dict(zip(r.pair_pos, r.pair_rank, strict=True)) == {1: 3, 2: 1}
    assert list(r.pair_ncand) == [3, 3]
    # AP con todos los positivos: orden pos2, neg3, neg4, pos1 -> (1/1 + 2/4) / 2
    assert r.query_ap[0] == pytest.approx(0.75)


def test_query_own_pass_is_excluded():
    # la propia pasada (índice 0) tiene el puntaje máximo y no puede contar
    r = run([100, 0.9, 0.8, 0.2, 0.1])
    assert list(r.pair_rank) == [1, 1]


def test_ties_do_not_favour_correct_answer():
    r = run([1, 0.5, 0.5, 0.5, 0.5])
    assert list(r.pair_rank) == [3, 3]  # los 2 negativos empatados cuentan por delante
    assert m.recall_at_k(r, 1) == 0.0
    # constante total: rango = N, nunca 1
    s = np.full((4, 6), 0.7)
    r = m.evaluate_pairs(s, [0, 0, 1, 1], [0, 0, 1, 1, -1, -2], [0, 1, 2, 3])
    assert list(r.pair_rank) == [5, 5, 5, 5]
    assert m.recall_at_k(r, 4) == 0.0
    assert m.recall_at_k(r, 5) == 1.0


def test_macro_vs_micro():
    # perro 0: 1 par acertado; perro 1: 3 pares fallados -> macro 0.5, micro 0.25
    r = m.PairResults(
        pair_query=np.arange(4),
        pair_pos=np.arange(4),
        pair_dog=np.array([0, 1, 1, 1]),
        pair_rank=np.array([1, 5, 5, 5]),
        pair_ncand=np.full(4, 10),
        query_dog=np.array([0, 1]),
        query_ap=np.array([1.0, 0.0]),
        query_index=np.array([0, 1]),
    )
    assert m.recall_at_k(r, 1) == 0.5
    assert m.recall_at_k(r, 1, macro=False) == 0.25
    assert m.recall_at_k(r, 10) == 1.0
    assert m.recall_at_k(r, 1, mask=np.array([False, True, True, True])) == 0.0


def test_distractor_labels_are_never_positives():
    r = m.evaluate_pairs(np.array([[0.3, 0.2, 0.1]]), [-1], [-1, -1, -1], [0])
    assert len(r.pair_rank) == 0


def test_bootstrap_ci_deterministic_and_degenerate():
    v, d = np.array([1.0, 0.0, 1.0, 1.0]), np.array([0, 1, 2, 3])
    assert m.bootstrap_ci(v, d, seed=1) == m.bootstrap_ci(v, d, seed=1)
    lo, hi = m.bootstrap_ci(v, d, seed=1)
    assert 0.0 <= lo <= 0.75 <= hi <= 1.0
    assert m.bootstrap_ci(np.ones(3), np.arange(3)) == (1.0, 1.0)


def test_random_scores_close_to_chance():
    # 300 consultas, cada una con 1 positivo, 300 negativos propios + distractores
    n = 300
    g_dog = np.concatenate([np.arange(n), np.arange(n), -np.ones(100, dtype=int)])
    rng = np.random.default_rng(0)
    r = m.evaluate_pairs(rng.random((n, len(g_dog))), np.arange(n), g_dog, np.arange(n))
    k = 10
    theory = m.chance_recall(r, k)
    assert theory == pytest.approx(k / (2 * n - 2 + 100 + 1))
    assert abs(m.recall_at_k(r, k) - theory) < 0.04
    s = m.summarize(r, n_boot=200)
    assert s["recall@10"]["ci95"][0] <= s["recall@10"]["macro"] <= s["recall@10"]["ci95"][1]


def test_drop_removes_negatives_per_query():
    drop = np.array([[False, False, False, True, False]])
    r = m.evaluate_pairs(np.array([[9, 0.1, 0.05, 0.5, 0.6]]), [0], G_DOG, [0], drop=drop)
    assert list(r.pair_rank) == [2, 2] and list(r.pair_ncand) == [2, 2]


def test_paired_bootstrap_diff_hand_case():
    dogs = np.array([0, 0, 1, 2])
    a = np.array([1.0, 1.0, 1.0, 1.0])
    b = np.array([0.0, 1.0, 0.0, 0.0])
    # diferencias por perro: 0.5, 1, 1 -> media 5/6
    d, lo, hi = m.paired_bootstrap_diff(a, b, dogs, n_boot=500, seed=3)
    assert d == pytest.approx(5 / 6)
    assert 0.5 <= lo <= d <= hi <= 1.0
    assert m.paired_bootstrap_diff(a, a, dogs) == (0.0, 0.0, 0.0)


@pytest.mark.parametrize("row", [[9, 0.9, 0.8, np.nan, 0.1], [9, np.nan, 0.8, 0.2, 0.1]])
def test_nan_scores_rejected(row):
    with pytest.raises(ValueError, match="no finitos"):
        run(row)
