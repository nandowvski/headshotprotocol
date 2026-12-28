#!/bin/sh
# compara os níveis: world.sheet.sh nome1 nome2... -> shots/world-niveis.png (linhas = lugar; colunas = baixo, médio, alto)
f=""; for n in "$@"; do for l in baixo medio alto; do f="$f shots/world-$n-$l.png"; done; done
montage $f -tile 3x -geometry 800x450+3+3 shots/world-niveis.png
