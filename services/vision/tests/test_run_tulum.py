from datetime import date
from pathlib import Path

import numpy as np
import pytest

from bench.run_tulum import (
    attribute_scores,
    build_items,
    haversine_km,
    hybrid_score,
    parse_when,
    query_indices,
    transform_key,
    valid_coords,
)


def photo(
    name,
    dog,
    d,
    t,
    total=1,
    ampm="PM",
    lat="20.0",
    lon="-87.45",
    sex="Male",
    color="Brown",
    size="big",
):
    row = {
        "AM/PM": ampm,
        "Date": d,
        "Time": t,
        "Latitude": lat,
        "Longitude": lon,
        "Sex": sex,
        "Color": color,
        "Size": size,
    }
    dogs = dog if isinstance(dog, set) else {dog}
    return dict(path=Path(name), dogs=dogs, total=total, row=row)


def test_parse_when():
    assert parse_when("2/8/21", "18:06").isoformat() == "2021-02-08T18:06:00"
    assert parse_when("2/26/21", "5:40", "PM").isoformat() == "2021-02-26T17:40:00"
    assert parse_when("2/26/21", "17:40", "PM").hour == 17  # ya en 24 h
    assert parse_when("2/26/21", "12:10", "PM").hour == 12
    assert parse_when("2/26/21", "12:10", "AM").hour == 0
    assert parse_when("2/26/21", "9:05", "AM").hour == 9


def test_items_use_ampm_and_validate_coordinates_and_exclusions():
    photos = [
        photo("a.jpg", "1", "2/8/21", "6:06"),  # PM -> 18:06
        photo("b.jpg", "1", "2/8/21", "9:00", ampm="AM"),
        photo("bad.jpg", "2", "2/8/21", "9:00", lat="87.466", lon="-87.466"),
        photo("ok.jpg", "2", "2/9/21", "9:00"),
        photo("nodog.jpg", "3", "2/8/21", "9:00"),
    ]
    items, st = build_items(photos, exclude={"nodog.jpg"})
    assert st == dict(no_dog_excluded=1, items_bad_geo=1, photos_bad_geo=1)
    assert [(i["dog"], i["date"]) for i in items] == [
        ("1", date(2021, 2, 8)),
        ("2", date(2021, 2, 9)),
    ]
    assert [p["path"].name for p in items[0]["photos"]] == [
        "b.jpg",
        "a.jpg",
    ]  # 9:00 AM antes de 18:06
    assert not valid_coords(87.466, -87.466) and valid_coords(20.21, -87.46)


def test_items_single_dog_dates_and_query():
    photos = [
        photo("c.jpg", "1", "2/9/21", "10:00"),
        photo("b.jpg", "1", "2/8/21", "18:30"),
        photo("a.jpg", "1", "2/8/21", "18:06"),  # primera del día 8 aunque llegue después
        photo("m.jpg", {"1", "2"}, "2/8/21", "18:00", total=2),  # varios perros: fuera
        photo("x.jpg", "2", "2/8/21", "11:00"),
        photo("n.jpg", "3", "2/8/21", "11:00", total=1) | dict(dogs={"3", "4"}),  # incoherente
    ]
    items, stats = build_items(photos)
    assert stats == dict(no_dog_excluded=0, items_bad_geo=0, photos_bad_geo=0)
    assert [(i["dog"], i["date"]) for i in items] == [
        ("1", date(2021, 2, 8)),
        ("1", date(2021, 2, 9)),
        ("2", date(2021, 2, 8)),
    ]
    assert [p["path"].name for p in items[0]["photos"]] == ["a.jpg", "b.jpg"]
    assert items[0]["query"]["path"].name == "a.jpg"
    assert all("m.jpg" not in [p["path"].name for p in i["photos"]] for i in items)
    assert query_indices(items) == [0, 1]  # solo el perro 1 tiene >= 2 días


def test_item_caps_at_5_keeps_first_and_means_location():
    photos = [
        photo(f"{k}.jpg", "1", "2/8/21", f"10:0{k}", lat=str(20.1 + k * 0.01)) for k in range(8)
    ]
    (it,), _ = build_items(photos)
    assert len(it["photos"]) == 5
    assert it["photos"][0]["path"].name == "0.jpg" == it["query"]["path"].name
    assert it["lat"] == pytest.approx(np.mean([p["lat"] for p in it["photos"]]))


def test_haversine():
    assert haversine_km(20.0, -87.0, 20.0, -87.0) == 0
    # 1 grado de latitud = 111,195 km con R = 6371,0088
    assert haversine_km(0.0, 0.0, 1.0, 0.0) == pytest.approx(111.195, abs=1e-3)
    assert haversine_km(0.0, 179.5, 0.0, -179.5) == pytest.approx(111.195, abs=1e-3)


def test_hybrid_hand_computed():
    # cos 0,5, d = 2 km, |dt| = 14 días: 0,7*0,5 + 0,2*e^-1 + 0,1*e^-1 = 0,35 + 0,3/e
    assert hybrid_score(0.5, 2.0, -14.0) == pytest.approx(0.35 + 0.3 / np.e)
    assert hybrid_score(1.0, 0.0, 0.0) == pytest.approx(1.0)  # techo del híbrido


def test_attribute_scores_exact_match():
    q = [("brown", "male", "big")]
    g = [("brown", "male", "big"), ("brown", "female", "big"), ("black", "female", "small")]
    assert attribute_scores(q, g).tolist() == [[3, 2, 0]]


def test_cache_key_differs_by_transform():
    sig = "/x/a.jpg|10|1"
    box = ((1, 2, 30, 40),)
    keys = {
        transform_key(sig, "full"),
        transform_key(sig, "crop", box),
        transform_key(sig, "crop", ((1, 2, 31, 40),)),
        transform_key(sig, "bg", box, fill="photo-mean-rgb"),
        transform_key(sig, "bg", box, fill="otro"),
        transform_key(sig, "crop"),  # sin caja
        transform_key(sig, "full_lb", fill="square-mean-rgb"),
        transform_key(sig, "crop_lb", box, fill="square-mean-rgb"),
    }
    assert len(keys) == 8


def test_letterbox_is_square_and_keeps_content():
    pytest.importorskip("PIL")
    from PIL import Image

    from bench.run_tulum import letterbox

    out = letterbox(Image.new("RGB", (40, 10), (200, 0, 0)))
    assert out.size == (40, 40)
    assert out.getpixel((20, 20)) == (200, 0, 0) and out.getpixel((0, 0)) == (200, 0, 0)
