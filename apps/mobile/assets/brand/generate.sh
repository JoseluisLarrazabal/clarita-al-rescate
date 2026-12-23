#!/usr/bin/env bash
# Regenera los PNG de apps/mobile/assets desde isotipo.svg (necesita rsvg-convert e ImageMagick).
set -euo pipefail
cd "$(dirname "$0")"

png() { rsvg-convert -w "$1" -h "$1" | convert png:- -strip "${@:2}"; }
# Ícono adaptativo: solo el dibujo. Las 48 unidades del isotipo ocupan los 72 dp visibles de un
# lienzo de 108 dp, así queda dentro de la zona segura de 66 dp.
mark='s/<rect [^>]*>//; s/viewBox="0 0 48 48"/viewBox="-12 -12 72 72"/'

# iOS: sin esquinas redondeadas ni canal alfa.
sed 's/ rx="14"//' isotipo.svg | png 1024 -alpha off png24:../icon.png
sed "$mark" isotipo.svg | png 1024 ../android-icon-foreground.png
sed "$mark; s/#F2B544/#FFFFFF/g" isotipo.svg | png 1024 ../android-icon-monochrome.png
png 1024 ../splash-icon.png <isotipo.svg
png 48 ../favicon.png <isotipo.svg
