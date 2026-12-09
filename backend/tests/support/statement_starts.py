"""List the first word of every statement in SysML text, as `(line, word)`.

A statement starts after `;`, `{` or `}`, and not inside a `doc` or a comment. The parser's
own tokenizer is used so the inventory sees the text the parser sees. `ref` before `part`
and `event` before `occurrence` are reported as `ref part` and `event occurrence`.
"""

from adapters.parser.subset_parser import _tokenize


def statement_starts(text: str) -> list[tuple[int, str]]:
    tokens = _tokenize(text)
    starts: list[tuple[int, str]] = []
    at_start = True
    in_doc = False
    for index, tok in enumerate(tokens):
        if tok.kind == "block_comment":
            if in_doc:  # the body of `doc /* ... */`
                in_doc = False
                at_start = True
            continue
        if tok.value in {";", "{", "}"}:
            at_start = True
            in_doc = False
            continue
        if not at_start:
            continue
        at_start = False
        word = tok.value
        following = tokens[index + 1].value if index + 1 < len(tokens) else ""
        if (word, following) in {("ref", "part"), ("event", "occurrence")}:
            word = f"{word} {following}"
        starts.append((tok.line, word))
        in_doc = word == "doc"
    return starts
