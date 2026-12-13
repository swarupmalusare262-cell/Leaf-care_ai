set -eu
for size in 192 512; do
  base64 -d "icon-$size.png.b64" > "public/icon-$size.png"
done
