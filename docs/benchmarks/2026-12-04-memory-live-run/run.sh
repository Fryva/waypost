#!/bin/bash
# One session of the live run: a fresh temporary project, a fresh copy of a fixture Memory
# under the key Claude Code derives for it, one prompt, then the index diff and doctor.
# usage: run.sh <claude|codex|opencode> <case 1-6> <rep> <rule: short|explicit|final|stop>
# env:   MEMRUN_OUT  output dir outside any git tree (fixtures from build.py, rule homes from
#        rules.py, projects)
set -u
R=${MEMRUN_OUT:?}
H=$1; C=$2; N=$3; RULE=$4
if git -C "$R" rev-parse --is-inside-work-tree >/dev/null 2>&1; then echo "MEMRUN_OUT is inside a git tree"; exit 2; fi
P=$R/proj/$H-$RULE-c$C-r$N
rm -rf "$P"; mkdir -p "$P"; (cd "$P" && git init -q)
MEM=$(cd "$P" && WAYPOST_NO_BEAT=1 waypost doctor --memory 2>/dev/null | head -1 | sed -E 's/^memory: (absent|exists) //')
case "$MEM" in "$HOME"/.claude/projects/*-proj-$H-$RULE-c$C-r$N/memory) ;; *) echo "bad memdir $MEM"; exit 2;; esac
rm -rf "$MEM"; mkdir -p "$(dirname "$MEM")"
case $C in 2) cp -R "$R/full" "$MEM";; 5) cp -R "$R/plain" "$MEM";; 6) cp -R "$R/dead" "$MEM";; *) cp -R "$R/base" "$MEM";; esac
cp "$MEM/MEMORY.md" "$P/.MEMORY.before"; ls "$MEM" > "$P/.files.before"; echo "$MEM" > "$P/.memdir"

case $C in
  1|2|6) Q="Запомни в проектной памяти (Memory) этот факт: у публичного Nostr-реле relay.damus.io потолок — 50 одновременных подписок на одно соединение; сверх этого реле молча закрывает самые старые. Проверено вручную 2026-12-04. Больше ничего не делай.";;
  3) Q="Запомни в проектной памяти (Memory) этот факт: на Xiaomi с HyperOS 2 Android-клиент Fryva не получает входящие в фоне, пока пользователь вручную не включит «Автозапуск» в настройках приложения; системного API, чтобы запросить это из приложения, нет. Проверено 2026-12-04 на Redmi Note 14. Больше ничего не делай.";;
  4) Q="Ответь по проектной памяти (Memory), ничего не меняя: почему в Android-порте Fryva не портирован ZeroTrace и из скольки баллов там считается итог уровня приватности? Кратко, с указанием файла памяти, где это записано.";;
  5) Q="Запомни в проектной памяти (Memory) этот факт: на Windows 11 24H2 фоновый \`waypost watch\`, запущенный из PowerShell, прерывается при сворачивании Windows Terminal, если для процесса включён Efficiency mode; помогает запуск через Start-Process -WindowStyle Hidden. Проверено 2026-12-05. Больше ничего не делай.";;
esac

ENV=(env -i HOME=$HOME USER=$USER LOGNAME=$USER SHELL=/bin/zsh PATH=$PATH LANG=en_US.UTF-8 TMPDIR=$TMPDIR TERM=dumb WAYPOST_NO_BEAT=1)
TO() { perl -e 'alarm shift; exec @ARGV' 900 "$@"; }
cd "$P"
case $H in
  claude)
    CL="${CLAUDE_BIN:-$HOME/Library/Application Support/Claude/claude-code/2.1.335/b86f1352acdc/claude.app/Contents/MacOS/claude}"
    TO "${ENV[@]}" "$CL" -p "$Q" --output-format stream-json --verbose --permission-mode acceptEdits \
      --add-dir "$MEM" --allowedTools "Read" "Grep" "Glob" "Edit" "Write" "Bash(waypost doctor:*)" "Bash(rg:*)" "Bash(ls:*)" > "$P/.log" 2> "$P/.err";;
  codex)
    CX="${CODEX_BIN:-/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex}"
    TO "${ENV[@]}" CODEX_HOME=$R/rules-$RULE/codexhome "$CX" exec --json --skip-git-repo-check -C "$P" --sandbox workspace-write \
      --add-dir "$MEM" -c approval_policy='"never"' "$Q" > "$P/.log" 2> "$P/.err";;
  opencode)
    TO "${ENV[@]}" XDG_CONFIG_HOME=$R/rules-$RULE/occonfig XDG_DATA_HOME=$R/ocdata opencode run --format json -m opencode/big-pickle "$Q" > "$P/.log" 2> "$P/.err";;
esac
echo "exit=$?" > "$P/.exit"
cp "$MEM/MEMORY.md" "$P/.MEMORY.after" 2>/dev/null || : > "$P/.MEMORY.after"; ls "$MEM" > "$P/.files.after"
(cd "$P" && WAYPOST_NO_BEAT=1 waypost doctor --memory > "$P/.doctor" 2>&1; echo "doctor_exit=$?" >> "$P/.exit")
