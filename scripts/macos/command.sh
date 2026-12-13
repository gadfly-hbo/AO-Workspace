#!/bin/bash
set -u
ao_repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
action="${1:-}"

# Finder does not inherit interactive shell initialization. Prepend common macOS tool locations.
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.volta/bin:$HOME/.asdf/shims:$HOME/.local/share/pnpm:$HOME/Library/pnpm:$HOME/Dev/Env/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin:${PATH:-}"

if ! command -v node >/dev/null 2>&1; then
  for candidate in "$HOME"/.nvm/versions/node/*/bin "$HOME"/.fnm/node-versions/*/installation/bin; do
    if [[ -x "$candidate/node" ]]; then
      export PATH="$candidate:$PATH"
      break
    fi
  done
fi

if ! command -v node >/dev/null 2>&1; then
  echo '未找到 Node.js（需要 >= 22.13.0）。请先安装 Node.js 或检查 PATH。' >&2
  ao_result=1
else
  node "$ao_repo/scripts/macos/launcher.mjs" "$action"
  ao_result=$?
fi

if [[ -t 0 && -t 1 ]]; then
  echo
  if [[ $ao_result -eq 0 ]]; then
    echo 'AO-Workbench 操作完成。'
  else
    echo 'AO-Workbench 操作失败，请查看上方信息；现场与数据已保留。'
  fi
  read -r -p '按回车关闭此窗口…' _
fi
exit "$ao_result"
