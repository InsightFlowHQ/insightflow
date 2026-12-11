#!/bin/sh
# Sets up InsightFlow on macOS and Linux, or updates it:   curl -fsSL __SITE__/install.sh | sh
# Everything goes in one folder, ~/.insightflow. No administrator rights needed.
# Your own files go in the folder you choose, and this script never touches them.
main() {
  set -eu
  base=${INSIGHTFLOW_HOME:-"$HOME/.insightflow"}
  source=${INSIGHTFLOW_SOURCE:-__SOURCE__/archive/refs/heads/main.tar.gz}
  app="$base/app" new="$base/app.new" node_dir="$base/node" temp="$base/download"

  say() { printf '  %s\n' "$1"; }
  stop() { printf '\n  %s\n\n' "$1" >&2; exit 1; }
  good_node() { "$1" -e 'const [a,b]=process.versions.node.split(".");process.exit(a>24||(a==24&&b>=12)?0:1)' >/dev/null 2>&1; }
  get() { if [ -f "$1" ]; then cp "$1" "$2"; else curl -fsSL "$1" -o "$2"; fi; }

  printf '\n  InsightFlow\n'
  command -v curl >/dev/null || stop 'Please install curl first.'
  command -v tar >/dev/null || stop 'Please install tar first.'
  if curl -fs --max-time 2 http://127.0.0.1:8790/api/ping 2>/dev/null | grep -q InsightFlow; then
    stop 'InsightFlow is already running. Go back to the page and press Test connection. To update it instead, close its window first.'
  fi
  mkdir -p "$base"
  rm -rf "$base/download" "$base/app.new"
  mkdir -p "$temp/app"

  # 1. Node.js: the one on this computer if it is new enough, otherwise a private copy from nodejs.org
  if ! good_node "$node_dir/bin/node"; then
    if good_node node; then rm -rf "$base/node"
    else
      say 'Downloading Node.js (about 30 MB)...'
      case "$(uname -s)" in Darwin) os=darwin ;; Linux) os=linux ;; *) stop 'This works on macOS and Linux. On Windows, use the PowerShell command.' ;; esac
      case "$(uname -m)" in arm64|aarch64) arch=arm64 ;; x86_64|amd64) arch=x64 ;; *) stop "There is no Node.js for this kind of computer ($(uname -m))." ;; esac
      from=https://nodejs.org/dist/latest-v24.x
      line=$(curl -fsSL "$from/SHASUMS256.txt" | grep -E "  node-v[0-9.]+-$os-$arch\.tar\.gz$") || stop 'Node.js could not be found on nodejs.org.'
      sum=${line%% *} file=${line##* }
      get "$from/$file" "$temp/node.tar.gz"
      if command -v sha256sum >/dev/null; then got=$(sha256sum "$temp/node.tar.gz"); else got=$(shasum -a 256 "$temp/node.tar.gz"); fi
      [ "${got%% *}" = "$sum" ] || stop 'The Node.js download was damaged. Please run the command again.'
      rm -rf "$base/node"; mkdir -p "$node_dir"
      tar -xzf "$temp/node.tar.gz" -C "$node_dir" --strip-components=1
    fi
  fi
  if [ -x "$node_dir/bin/node" ]; then PATH="$node_dir/bin:$PATH"; export PATH; fi

  # 2. InsightFlow itself
  say 'Downloading InsightFlow...'
  get "$source" "$temp/app.tar.gz"
  tar -xzf "$temp/app.tar.gz" -C "$temp/app" --strip-components=1
  mv "$temp/app" "$new"
  say 'Installing (this takes a minute)...'
  (cd "$new" && npm ci --omit=dev --ignore-scripts --no-fund --no-audit --loglevel=error --no-update-notifier >/dev/null) || stop 'Installing failed. Check your internet connection and run the command again.'
  rm -rf "$base/app"
  mv "$new" "$app"
  rm -rf "$base/download"

  # 3. The command that starts it next time
  cat > "$base/start.sh" <<'END'
#!/bin/sh
here=$(cd "$(dirname "$0")" && pwd)
[ -x "$here/node/bin/node" ] && PATH="$here/node/bin:$PATH"
exec node "$here/app/start.js" "$@"
END
  say 'Installed.'
  # this script arrives through a pipe, so questions must read from the terminal itself
  if [ -t 1 ] && [ -r /dev/tty ]; then exec sh "$base/start.sh" --setup </dev/tty; else exec sh "$base/start.sh" --setup; fi
}
main
