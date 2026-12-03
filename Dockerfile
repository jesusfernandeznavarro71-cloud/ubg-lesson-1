FROM debian:bookworm

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y \
    xfce4 xfce4-terminal dbus-x11 \
    curl gnupg2 ca-certificates \
    firefox-esr nginx apache2-utils \
    && rm -rf /var/lib/apt/lists/*

RUN curl -sL -o /tmp/kasmvnc.deb "https://github.com/kasmtech/KasmVNC/releases/download/v1.5.2/kasmvncserver_debian_bookworm_1.5.2_amd64.deb" \
    && dpkg -i /tmp/kasmvnc.deb || (apt-get update && apt-get install -f -y) \
    && rm /tmp/kasmvnc.deb

RUN mkdir -p /root/.vnc && \
    echo '#!/bin/sh\nexec xfce4-session' > /root/.vnc/xstartup && \
    chmod +x /root/.vnc/xstartup && \
    touch /root/.vnc/.de-was-selected

RUN mkdir -p /usr/share/applications && \
    echo '[Desktop Entry]\nName=Firefox\nExec=/usr/bin/firefox-esr\nIcon=firefox-esr\nTerminal=false\nType=Application\nCategories=Network;WebBrowser;' > /usr/share/applications/firefox.desktop

RUN echo 'server {\n    listen 8080;\n    server_name _;\n    location / {\n        proxy_pass https://127.0.0.1:8444;\n        proxy_ssl_verify off;\n        proxy_ssl_server_name on;\n        proxy_ssl_name localhost;\n        proxy_set_header Authorization "Basic cm9vdDpyb290cm9vdA==";\n        proxy_set_header Host $host;\n        proxy_http_version 1.1;\n        proxy_set_header Upgrade $http_upgrade;\n        proxy_set_header Connection "upgrade";\n        proxy_read_timeout 86400;\n    }\n}' > /etc/nginx/sites-available/kasmvnc && \
    rm -f /etc/nginx/sites-enabled/default && \
    ln -sf /etc/nginx/sites-available/kasmvnc /etc/nginx/sites-enabled/kasmvnc

RUN echo '#!/bin/bash\n\
rm -f /tmp/.X*-lock /tmp/.X11-unix/X* 2>/dev/null\n\
echo -e "rootroot\\nrootroot\\n" | kasmvncpasswd -u root -w 2>/dev/null\n\
nginx\n\
while true; do\n\
  if ! kasmvncserver -list 2>/dev/null | grep -q ":1"; then\n\
    rm -f /tmp/.X1-lock /tmp/.X11-unix/X1 2>/dev/null\n\
    printf "2\\n" | kasmvncserver :1 -geometry 1280x800 -depth 24 -websocketPort 8444\n\
  fi\n\
  sleep 5\n\
done' > /start.sh && chmod +x /start.sh

EXPOSE 8080
CMD ["/start.sh"]