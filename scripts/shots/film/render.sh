#!/bin/sh
set -eu
work=.shots/film
out="$work/stage"
export HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1 HYPERFRAMES_NO_UPDATE_CHECK=1 HYPERFRAMES_SKIP_SKILLS=1
(
  cd "$work/composition"
  hyperframes lint
  time hyperframes render --fps 60 --quality looks --output ../stage/verdict-demo.mp4
)
film="$out/verdict-demo.mp4"
ffprobe -v error -select_streams v:0 -show_entries stream=width,height,avg_frame_rate,nb_frames -of json "$film" > "$work/stream.json"
ffmpeg -v error -i "$film" -an -vf "signalstats,metadata=print:file=$work/frames.log" -f null -
frames=$(node scripts/shots/film/verify.mjs)
ffmpeg -v error -y -i "$film" -an -vf 'scale=1280:-2:flags=lanczos,fps=30' -c:v libx264 -preset slow -crf 24 -pix_fmt yuv420p -movflags +faststart "$out/preview.mp4"
ffmpeg -v error -y -ss 2.25 -i "$film" -frames:v 1 "$out/poster.png"
ffmpeg -v error -y -i "$film" -vf "select='$frames',scale=480:-2:flags=lanczos,tile=3x6:padding=6:margin=6" -frames:v 1 "$out/contact.png"
cp "$work/commit.txt" "$work/chrome.txt" "$work/ffmpeg.txt" "$out/"
mv "$out/holds" "$work/holds"
mv "$out" "$work/out"
