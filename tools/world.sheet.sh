#!/bin/sh
# junta fotos numa folha: world.sheet.sh saida a b c d
o=$1; shift; f=""; for n in "$@"; do f="$f shots/world-$n.png"; done
montage $f -tile 2x -geometry 960x540+4+4 shots/world-$o.png
