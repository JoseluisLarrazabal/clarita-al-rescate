import numpy as np
import pytest

from bench.run_detector import calibrate, photo_file, split_by_dog, wilson


def test_wilson_hand_checked():
    lo, hi = wilson(0, 10)  # límite inferior 0, superior = z²/(n+z²)
    assert lo == 0 and hi == pytest.approx(3.8415 / 13.8415, abs=1e-4)
    lo, hi = wilson(5, 10)
    assert (lo, hi) == pytest.approx((0.2366, 0.7634), abs=1e-3)


def test_photo_file():
    assert photo_file("20210215_180807(0)") == "20210215_180807_0_.jpg"
    assert photo_file("20210224_175814 (NOTE)") == "20210224_175814.jpg"


def test_calibrate_highest_threshold_with_at_most_5pct_rejects():
    s = np.arange(1, 41) / 100  # 0.01..0.40, n=40 -> 2 rechazos permitidos
    t = calibrate(s)
    assert t == 0.03 and (s < t).sum() == 2  # 0.01 y 0.02 rechazados; 0.03 pasa
    assert (s < 0.04).sum() == 3  # un umbral mayor ya pasa del 5 %


def test_split_keeps_shared_photos_and_dogs_together():
    mk = lambda n, dogs: dict(path=type("P", (), {"name": n})(), dogs=set(dogs))  # noqa: E731
    photos = [mk("a", "12"), mk("b", "2"), mk("c", "3"), mk("d", "34"), mk("e", "5"), mk("f", "6")]
    cal = split_by_dog(photos)
    side = {}
    for p, c in zip(photos, cal, strict=True):
        for d in p["dogs"]:
            assert side.setdefault(d, c) == c  # un perro nunca en los dos lados
    assert side["1"] == side["2"] and side["3"] == side["4"]
    assert (cal == split_by_dog(photos)).all()  # semilla fija


def _res(lat, k, n=150):
    from bench.run_detector import rate

    return dict(latency_ms=lat, modes=dict(animal=dict(false_accept_other=rate(k, n))))


def test_choose_detector_overlap_goes_to_faster_else_fewer_fa():
    from bench.run_detector import choose_detector

    c = choose_detector({"a": _res(200, 10), "b": _res(260, 6)}, "animal", "false_accept_other")
    assert c["ci_overlap"] and c["chosen"] == "a"
    c = choose_detector({"a": _res(200, 60), "b": _res(260, 2)}, "animal", "false_accept_other")
    assert not c["ci_overlap"] and c["chosen"] == "b"


def test_calibrate_too_many_empty_photos_raises():
    s = np.array([0.0] * 3 + [0.5] * 37)  # 7,5 % sin caja, > 5 %
    with pytest.raises(ValueError, match="Calibración imposible"):
        calibrate(s)
