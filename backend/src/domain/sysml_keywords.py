"""SysML v2 reserved words, classed by what the subset parser does with them.

The list is written from the language specification (reserved words, clause 8.2.2.1.2);
there is no copy of the grammar in the repository to check it against.

`start` and `done` are not reserved words: they come from the standard library and stay
markers in action flows.
"""

from __future__ import annotations

from typing import Literal

# Words that open a statement the parser reads into the model.
SUPPORTED = frozenset(
    {
        "package", "part", "port", "connection", "connect", "interface", "dependency",
        "allocate", "allocation", "bind", "binding", "flow", "view", "expose", "filter",
        "occurrence", "message", "interaction", "state", "transition", "action",
        "succession", "first", "then", "perform", "case", "use", "requirement",
        "attribute", "doc", "actor", "include", "objective", "subject", "satisfy",
        "import", "private", "public", "abstract", "def",
    }
)  # fmt: skip

# Words the parser does not read into the model; a statement that starts with one is skipped
# with a warning. `fork` ... `exit` and `metadata`/`enum` are planned or special-cased: a
# statement the parser has no branch for yet is skipped like the others.
PLANNED = frozenset(
    {"fork", "join", "merge", "decide", "if", "else", "entry", "do", "exit", "metadata", "enum"}
)

UNSUPPORTED = frozenset(
    {
        "item", "alias", "calc", "assert", "render", "rendering", "constraint", "require",
        "assume", "verification", "verify", "analysis", "concern", "viewpoint",
        "stakeholder", "frame", "individual", "snapshot", "timeslice", "variant",
        "variation", "exhibit", "in", "out", "inout", "end", "send", "assign", "for",
        "while", "loop", "until", "terminate", "return", "language", "comment", "rep",
        "library", "standard", "parallel", "derived", "readonly", "constant", "ordered",
        "nonunique", "protected", "locale", "redefines", "subsets", "specializes",
        "references", "req",
        # kernel (KerML) words that SysML models seldom write
        "assoc", "behavior", "bool", "chains", "class", "classifier", "composite",
        "conjugate", "conjugates", "conjugation", "connector", "const", "datatype",
        "differences", "disjoining", "disjoint", "expr", "feature", "featured",
        "featuring", "function", "intersects", "inv", "inverse", "inverting",
        "member", "metaclass", "multiplicity", "namespace", "portion", "predicate",
        "redefinition", "referencing", "specialization", "step", "struct",
        "subclassifier", "subset", "subsetting", "subtype", "superclassing", "type",
        "typed", "typing", "union", "unions", "var",
    }
)  # fmt: skip

# Words that read as a statement start only in a context of their own: `accept` in a state
# body or an action flow, `event` before `occurrence`, `ref` before `part`. Where the parser
# has no branch for the context, the statement is unsupported.
CONTEXTUAL = frozenset({"accept", "event", "ref"})

# Expression and relation words. They never start a statement, so one in member position
# is a leftover of a statement the parser has already given up on.
EXPRESSION_WORDS = frozenset(
    {
        "about", "after", "all", "and", "as", "at", "by", "crosses", "default", "defined",
        "from", "hastype", "implies", "istype", "meta", "not", "null", "of", "or", "to",
        "true", "false", "via", "when", "xor",
    }
)  # fmt: skip

RESERVED = SUPPORTED | PLANNED | UNSUPPORTED | CONTEXTUAL | EXPRESSION_WORDS

Classification = Literal["supported", "unsupported", "expression", "name"]


def classify(word: str) -> Classification:
    """How a statement starting with `word` is treated.

    The parser asks after every branch that reads a statement has declined it, so a contextual
    word (`accept`, `event`, `ref`) that reaches here has no reading in its scope.
    """
    if word in SUPPORTED:
        return "supported"
    if word in PLANNED or word in UNSUPPORTED or word in CONTEXTUAL:
        return "unsupported"
    if word in EXPRESSION_WORDS:
        return "expression"
    return "name"
