#!/bin/sh
# From the film itself: a small preview, ten frames of every transition (5 each side of its middle), how much each frame differs from the one before.
set -e
cd out; f=verdict-story-c.mp4
ffprobe -v error -show_entries stream=codec_name,profile,pix_fmt,width,height,avg_frame_rate,nb_frames,duration:format=size,bit_rate -of default=nw=1 $f | tee film.txt
ffmpeg -v error -y -i $f -an -vf scale=1280:-2:flags=lanczos,fps=30 -c:v libx264 -preset slow -crf 24 -pix_fmt yuv420p -movflags +faststart preview.mp4
ffmpeg -v error -y -i $f -vf "signalstats,metadata=print:key=lavfi.signalstats.YDIF:file=jumps.txt" -f null -
mkdir -p frames; node ../frames.mjs
for i in $(ls frames/*.txt); do n=$(basename "$i" .txt); ffmpeg -v error -y -i $f -vf "select='$(cat "$i")',scale=640:-2:flags=lanczos,tile=5x2:padding=6" -frames:v 1 "frames/$n.png"; done
ffmpeg -v error -y -i $f -vf "select='$(cat frames/holds.txt)'" -fps_mode vfr frames/hold-%02d.png
rm frames/*.txt; ls -la . frames
