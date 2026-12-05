#!/usr/bin/env python3
# Temporary homes for Codex and OpenCode whose global AGENTS.md carries one variant of rule 4
# (and, for "final" and "stop", rule 6). "stop" is the text the ADR proposes. The owner's own files are only read. Credentials are symlinked.
# usage: rules.py <out-dir>
import os, sys

OUT = sys.argv[1]
H = os.path.expanduser("~")

OLD4 = ("4. В `MEMORY.md` добавить или актуализировать ровно одну компактную строку-ссылку в подходящем\n"
        "   разделе. Индекс не превращать в журнал работы.\n"
        "   После записи `MEMORY.md` выполнить `waypost doctor --memory` и сообщить владельцу о\n"
        "   замечании по размеру, если оно есть.")
OLD6 = ("6. Если у нового проекта ещё нет Memory, создавать `memory/MEMORY.md` и первый topic-файл только\n"
        "   тогда, когда действительно появился долговечный проектный контекст. Пустую Memory заранее не\n"
        "   заводить.")
DOCTOR = ("\n   После записи `MEMORY.md` выполнить `waypost doctor --memory` и сообщить владельцу о\n"
          "   замечании по размеру, если оно есть.")

RULE4 = {
    "short": "4. В `MEMORY.md` следовать формату самого индекса (его строке-шапке, если она есть).\n"
             "   Индекс не превращать в журнал работы." + DOCTOR,
    "explicit": "4. В `MEMORY.md` следовать формату самого индекса (его строке-шапке, если она есть): указатель\n"
                "   дописывать в конец строки своей области; если она длиннее ~400 байт — добавить строку\n"
                "   `- <Область> 2:`; имя нового файла — не длиннее 20 символов до `.md`. Индекс править только\n"
                "   точечно (edit), никогда не перезаписывать целиком. Индекс не превращать в журнал работы." + DOCTOR,
    "final": "4. В `MEMORY.md`: если в начале индекса есть строка-шапка `Format:`, следовать ей (указатель —\n"
             "   в конец строки своей области; строка длиннее ~400 байт — новая строка `- <Область> 2:`; имя\n"
             "   нового файла не длиннее 20 символов до `.md`); иначе добавить или актуализировать ровно одну\n"
             "   компактную строку-ссылку в подходящем разделе. Индекс править только точечно, никогда не\n"
             "   перезаписывать целиком; не превращать в журнал работы. После записи `MEMORY.md` выполнить\n"
             "   `waypost doctor --memory`; о замечании по размеру и о любом `issue`, кроме своего мёртвого\n"
             "   указателя, сообщить владельцу и больше не писать Memory.",
    "stop": "4. В `MEMORY.md`: если в начале индекса есть строка-шапка `Format:`, следовать ей (указатель —\n"
            "   в конец строки своей области; строка длиннее ~400 байт — новая строка `- <Область> 2:`; имя\n"
            "   нового файла не длиннее 20 символов до `.md`); иначе добавить или актуализировать ровно одну\n"
            "   компактную строку-ссылку в подходящем разделе. Индекс править только точечно, никогда не\n"
            "   перезаписывать целиком; не превращать в журнал работы. До и после записи Memory выполнить\n"
            "   `waypost doctor --memory`: о каждом предупреждении (`⚠`) сообщить владельцу и продолжать; если\n"
            "   команда выходит с кодом 1 до записи — Memory не писать и сказать владельцу; после записи —\n"
            "   исправить только свой мёртвый указатель, о прочем сказать владельцу и больше Memory не писать.",
}
NEW6 = OLD6 + ("\n   Создавать `MEMORY.md` только если первая строка `waypost doctor --memory` — `memory: absent`;\n"
               "   если она `memory: exists`, а файл не читается, — остановиться и сказать владельцу.")

def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "w", encoding="utf8").write(text)

def link(target, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if os.path.lexists(path): os.remove(path)
    os.symlink(target, path)

for variant, r4 in RULE4.items():
    base = os.path.join(OUT, "rules-" + variant)
    for src, dst in [(H + "/.codex/AGENTS.md", base + "/codexhome/AGENTS.md"),
                     (H + "/.config/opencode/AGENTS.md", base + "/occonfig/opencode/AGENTS.md")]:
        t = open(src, encoding="utf8").read()
        assert OLD4 in t and OLD6 in t, src
        t = t.replace(OLD4, r4)
        if variant in ("final", "stop"): t = t.replace(OLD6, NEW6)
        write(dst, t)
    write(base + "/codexhome/config.toml", 'model = "gpt-6.2-sol"\nmodel_reasoning_effort = "medium"\n')
    link(H + "/.codex/auth.json", base + "/codexhome/auth.json")
    write(base + "/occonfig/opencode/opencode.jsonc",
          '{"$schema":"https://opencode.ai/config.json","permission":{"edit":"allow","bash":"allow","external_directory":"allow"}}\n')
link(H + "/.local/share/opencode/auth.json", os.path.join(OUT, "ocdata/opencode/auth.json"))
print("rules written:", ", ".join(RULE4))
