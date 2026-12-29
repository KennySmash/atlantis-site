#!/bin/sh
# Stylise the moon photograph for the night sky: crop to the disc, soften, and settle its greys into a few flat tones.
cd "$(dirname "$0")" || exit 1
magick full_moon_2025-10-06.jpg -crop 515x515+45+45 +repage -colorspace Gray -resize 512x512! \
	-statistic Median 9x9 -blur 0x3 -normalize -level 18%,92% \
	\( +clone -posterize 6 -blur 0x2.2 \) -compose blend -define compose:args=65 -composite \
	-level 0%,100% +level 46%,97% -resize 256x256 -strip -quality 82 ../../../static/city/moon.webp
