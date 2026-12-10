import numpy as np

from bench.detect import ANIMALS, Detector, cache_load, cache_save, only


def test_roundtrip_with_empty_and_multiple(tmp_path):
    f = tmp_path / "d.npz"
    have = {"a": np.zeros((0, 6)), "b": np.arange(12.0).reshape(2, 6), "c": np.ones((1, 6))}
    cache_save(f, "id1", have)
    got = cache_load(f, "id1")
    assert [got[k].shape for k in "abc"] == [(0, 6), (2, 6), (1, 6)]
    assert (got["b"] == have["b"]).all()
    assert cache_load(f, "otro") == {}  # otra identidad (modelo/pesos/preproceso)
    assert cache_load(tmp_path / "no.npz", "id1") == {}


def test_only_filters_by_class():
    d = [((0, 0, 1, 1), 0.9, "horse"), ((0, 0, 2, 2), 0.2, "dog")]
    assert only(d, {"dog"}) == [((0, 0, 2, 2), 0.2)]
    assert [s for _, s in only(d, ANIMALS)] == [0.9, 0.2]


def test_detector_has_latency_method():
    assert callable(getattr(Detector, "latency_ms", None))
