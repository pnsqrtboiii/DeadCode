# 1. Global linken (als Entwickler)
sudo npm link

# ODER: Global installieren
sudo npm install -g ~/deadcode-tool

# 2. Berechtigungen setzen
chmod +x ~/deadcode-tool/bin/deadcode

# 3. In PATH einfügen (falls npm link nicht funktioniert)
sudo ln -s ~/deadcode-tool/bin/deadcode /usr/local/bin/deadcode