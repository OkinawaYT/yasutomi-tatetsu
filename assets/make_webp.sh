#!/bin/sh
# 元画像（PNG）から、サイトが読み込む軽い画像を作り直す。
# me.png / me_icon.png / img/*.png を差し替えたら、このスクリプトを1回実行する。
#   sh assets/make_webp.sh      （要: brew install webp imagemagick）
set -e
cd "$(dirname "$0")"
cwebp -quiet -q 82 -resize 600 0 me.png -o me.webp
cwebp -quiet -q 85 -resize 84 84 me_icon.png -o me_icon.webp
magick me_icon.png -background white -flatten -resize 512x512 -strip -quality 85 og.jpg
for f in img/*.png; do
  n="${f%.png}"
  cwebp -quiet -q 80 -resize 1600 0 "$f" -o "$n.webp"
  cwebp -quiet -q 78 -resize 640 0 "$f" -o "$n-640.webp"
done
