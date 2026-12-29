#!/bin/sh
# Runs a hook script with node. A hook's shell can lack the PATH a login shell sets, so this also looks where node is
# usually installed. With no node it exits 0: a missing runtime must not fail every tool call.
nvm_node=
nvm_major=0
for candidate in "$HOME"/.nvm/versions/node/v*/bin/node; do
  [ -x "$candidate" ] || continue
  version=${candidate#"$HOME"/.nvm/versions/node/v}
  major=${version%%.*}
  if [ "$major" -ge "$nvm_major" ]; then nvm_node=$candidate nvm_major=$major; fi
done

for node in "$(command -v node)" "$HOME/.local/bin/node" "$HOME/opt/node/bin/node" "$HOME/.volta/bin/node" "$nvm_node" /opt/homebrew/bin/node /usr/local/bin/node /usr/bin/node; do
  if [ -x "$node" ]; then exec "$node" "$1"; fi
done
exit 0
