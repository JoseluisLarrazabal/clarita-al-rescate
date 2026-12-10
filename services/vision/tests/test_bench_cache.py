import os

import numpy as np

from bench.run_benchmark import cache_load, cache_save, file_sig


def test_changed_file_invalidates_entry(tmp_path):
    img = tmp_path / "a.jpg"
    img.write_bytes(b"abc")
    cache = tmp_path / "m.npz"
    cache_save(cache, "id1", {file_sig(img): np.ones(3, dtype=np.float32)})
    assert file_sig(img) in cache_load(cache, "id1")
    img.write_bytes(b"abcd")  # distinto tamaño
    assert file_sig(img) not in cache_load(cache, "id1")
    img.write_bytes(b"abc")
    os.utime(img, ns=(1, 1))  # mismo contenido y tamaño, otro mtime
    assert file_sig(img) not in cache_load(cache, "id1")


def test_identity_mismatch_discards_cache(tmp_path):
    img = tmp_path / "a.jpg"
    img.write_bytes(b"abc")
    cache = tmp_path / "m.npz"
    cache_save(cache, "weights@rev1|Resize(224)", {file_sig(img): np.ones(3)})
    assert cache_load(cache, "weights@rev1|Resize(224)")
    assert cache_load(cache, "weights@rev1|Resize(256)") == {}
    assert cache_load(tmp_path / "missing.npz", "x") == {}
