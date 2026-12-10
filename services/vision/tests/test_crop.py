import math

from app.crop import choose_dog, clamp_box, expand_box

SIZE = (100, 200)  # ancho, alto


def test_no_detections_is_no_dog():
    assert choose_dog([], 0.5, SIZE) is None


def test_below_threshold_is_no_dog_and_equal_passes():
    d = [((10, 10, 50, 50), 0.49)]
    assert choose_dog(d, 0.5, SIZE) is None
    assert choose_dog([((10, 10, 50, 50), 0.5)], 0.5, SIZE) is not None


def test_margin_10_percent_per_side():
    # caja 40x40 en (20,20): margen 4 por lado -> (16,16,64,64)
    r = choose_dog([((20, 20, 60, 60), 0.9)], 0.5, SIZE)
    assert r.main == (16, 16, 64, 64)
    assert r.boxes == [(20, 20, 60, 60)]


def test_similar_scores_larger_wins():
    big = ((0, 0, 80, 80), 0.75)  # 0.75 >= 0.7 * 0.9 compite: 0.75 * 80 = 60
    small = ((0, 100, 20, 120), 0.9)  # 0.9 * 20 = 18
    below = ((0, 150, 90, 190), 0.3)  # fuera por umbral
    r = choose_dog([small, below, big], 0.5, SIZE)
    assert r.main_score == 0.75
    assert r.boxes == [(0, 0, 80, 80), (0, 100, 20, 120)]  # la elegida primero


def test_dog_vs_large_handlebar():
    dog = ((0, 0, 20, 20), 0.73)  # 0.73 * 20 = 14.6
    handlebar = ((0, 50, 90, 190), 0.24)  # 0.24 < 0.7 * 0.73: no compite, aunque 0.24 * 112 = 27
    assert choose_dog([handlebar, dog], 0.2, SIZE).main_score == 0.73


def test_dog_vs_large_scribble():
    dog = ((0, 0, 20, 20), 0.91)  # 0.91 * 20 = 18
    scribble = ((0, 50, 90, 190), 0.55)  # 0.55 < 0.637: no compite, aunque 0.55 * 112 = 62
    assert choose_dog([scribble, dog], 0.5, SIZE).main_score == 0.91


def test_box_at_border_is_clamped():
    # caja (0,0,50,50): el margen se sale por arriba/izquierda y se recorta; 5 por derecha/abajo
    assert expand_box((0, 0, 50, 50), SIZE) == (0, 0, 55, 55)
    # caja que se sale de la imagen: se recorta antes de elegir y de agrandar
    r = choose_dog([((80, 150, 130, 260), 0.9)], 0.5, SIZE)
    assert r.boxes == [(80, 150, 100, 200)]
    assert r.main == (78, 145, 100, 200)


def test_degenerate_boxes_ignored():
    for box in [(10, 10, 10, 50), (50, 50, 10, 10), (-20, -20, -5, -5), (150, 0, 200, 50),
                (0, 0, math.nan, 10), (0, 0, math.inf, 10)]:  # fmt: skip
        assert clamp_box(box, SIZE) is None
        assert choose_dog([(box, 0.99)], 0.5, SIZE) is None
    # una degenerada no tapa a una buena
    r = choose_dog([((10, 10, 10, 50), 0.99), ((10, 10, 50, 50), 0.6)], 0.5, SIZE)
    assert r.boxes == [(10, 10, 50, 50)]


def test_tie_keeps_first():
    a, b = ((0, 0, 40, 40), 0.8), ((50, 50, 90, 90), 0.8)
    assert choose_dog([a, b], 0.5, SIZE).boxes[0] == (0, 0, 40, 40)


def test_same_animal_two_classes_is_one_box():
    r = choose_dog([((10, 10, 50, 50), 0.9), ((10, 10, 50, 50), 0.4)], 0.2, SIZE)
    assert r.boxes == [(10, 10, 50, 50)]


def test_two_separate_dogs_are_two_boxes():
    r = choose_dog([((10, 10, 50, 50), 0.9), ((55, 100, 95, 140), 0.8)], 0.2, SIZE)
    assert len(r.boxes) == 2 and r.boxes[0] == (10, 10, 50, 50)


def test_duplicate_iou_limit():
    # cajas de 100 de ancho desplazadas dx: IoU = (100-dx)/(100+dx); dx=17.65 -> 0.70
    def n(dx):
        return len(
            choose_dog(
                [((0, 0, 100, 10), 0.9), ((dx, 0, 100 + dx, 10), 0.8)], 0.2, (400, 100)
            ).boxes
        )

    assert n(17) == 1  # IoU 0,709 >= 0,7
    assert n(18) == 2  # IoU 0,695 < 0,7
