#!/bin/bash

# Clean any stale locks
rm -f /tmp/.X*-lock /tmp/.X11-unix/X* 2>/dev/null

# Start KasmVNC
printf "2\n" | kasmvncserver :1 -geometry 1280x800 -depth 24 -websocketPort 8444 &

# Wait for it to be ready
sleep 5

# Start nginx
nginx

# Keep container alive
wait