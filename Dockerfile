FROM debian:trixie

ENV DEBIAN_FRONTEND=noninteractive

# Install XFCE, KasmVNC, and apps
RUN apt-get update && apt-get install -y \
    xfce4 xfce4-terminal dbus-x11 \
    curl gnupg2 ca-certificates \
    firefox-esr \
    && rm -rf /var/lib/apt/lists/*

# Install VS Code
RUN curl -sL "https://code.visualstudio.com/sha/download?build=stable&os=linux-deb-x64" -o /tmp/vscode.deb \
    && apt-get install -y /tmp/vscode.deb && rm /tmp/vscode.deb

# Install Cursor
RUN curl -sL "https://www.cursor.com/api/download?platform=linux-x64&releaseTrack=stable" | grep -oP '"debUrl":"\K[^"]+' | xargs -I{} curl -sL "{}" -o /tmp/cursor.deb \
    && apt-get install -y /tmp/cursor.deb && rm /tmp/cursor.deb

# Install Antigravity
RUN curl -sL "https://edgedl.me.gvt1.com/edgedl/release2/j0qc3/antigravity/stable/2.9.0-4671306730438656/linux-x64/Antigravity%20IDE.tar.gz" -o /tmp/antigravity.tar.gz \
    && tar xzf /tmp/antigravity.tar.gz -C /opt/ && rm /tmp/antigravity.tar.gz \
    && ln -sf "/opt/Antigravity IDE/bin/antigravity-ide" /usr/bin/antigravity

# Install KasmVNC
RUN curl -sL -o /tmp/kasmvnc.deb "https://github.com/kasmtech/KasmVNC/releases/download/v1.5.2/kasmvncserver_debian_bookworm_1.5.2_amd64.deb" \
    && apt-get install -y /tmp/kasmvnc.deb && rm /tmp/kasmvnc.deb

# Install nginx for proxy
RUN apt-get install -y nginx apache2-utils

# Setup KasmVNC password
RUN echo -e "rootroot\nrootroot\n" | kasmvncpasswd -u root -w

# Setup XFCE session
RUN mkdir -p /root/.vnc && \
    echo '#!/bin/sh\nexec xfce4-session' > /root/.vnc/xstartup && \
    chmod +x /root/.vnc/xstartup && \
    touch /root/.vnc/.de-was-selected

# Desktop entries with --no-sandbox
RUN mkdir -p /usr/share/applications && \
    echo '[Desktop Entry]\nName=Visual Studio Code\nExec=/usr/bin/code --no-sandbox --user-data-dir=/root/.vscode\nIcon=code\nTerminal=false\nType=Application\nCategories=Development;IDE;' > /usr/share/applications/code.desktop && \
    echo '[Desktop Entry]\nName=Cursor\nExec=/usr/bin/cursor --no-sandbox --user-data-dir=/root/.cursor\nIcon=cursor\nTerminal=false\nType=Application\nCategories=Development;IDE;' > /usr/share/applications/cursor.desktop && \
    echo '[Desktop Entry]\nName=Antigravity\nExec=/usr/bin/antigravity --no-sandbox --user-data-dir=/root/.antigravity\nIcon=antigravity\nTerminal=false\nType=Application\nCategories=Development;IDE;' > /usr/share/applications/antigravity.desktop && \
    echo '[Desktop Entry]\nName=Firefox\nExec=/usr/bin/firefox-esr\nIcon=firefox-esr\nTerminal=false\nType=Application\nCategories=Network;WebBrowser;' > /usr/share/applications/firefox.desktop

# Nginx config - proxy 8080 to KasmVNC 8444 with auth
RUN echo 'server {\n    listen 8080;\n    server_name _;\n    location / {\n        proxy_pass https://127.0.0.1:8444;\n        proxy_ssl_verify off;\n        proxy_ssl_server_name on;\n        proxy_ssl_name localhost;\n        proxy_set_header Authorization "Basic cm9vdDpyb290cm9vdA==";\n        proxy_set_header Host $host;\n        proxy_http_version 1.1;\n        proxy_set_header Upgrade $http_upgrade;\n        proxy_set_header Connection "upgrade";\n        proxy_read_timeout 86400;\n    }\n}' > /etc/nginx/sites-available/kasmvnc && \
    rm -f /etc/nginx/sites-enabled/default && \
    ln -sf /etc/nginx/sites-available/kasmvnc /etc/nginx/sites-enabled/kasmvnc

# Start script
COPY start.sh /start.sh
RUN chmod +x /start.sh

EXPOSE 8080
CMD ["/start.sh"]