"""
Loads the business-specific sourcing targets from config/sourcing.json.

The scripts in this folder are generic. Which places to search, which search
phrases to use and which job titles to prefer all come from that JSON file.
To point the scripts at another file, set SALES_ENGINE_SOURCING_CONFIG=/path/to/file.json.
"""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
PATH = os.environ.get("SALES_ENGINE_SOURCING_CONFIG") or os.path.join(HERE, "..", "config", "sourcing.json")


def _clean(d):
    """Drops the "_about" notes from a dict."""
    return {k: v for k, v in d.items() if not k.startswith("_")}


with open(PATH, encoding="utf-8") as f:
    CFG = json.load(f)

GTA = [tuple(x) for x in CFG["regions"]["gta"]]
COTTAGE = [tuple(x) for x in CFG["regions"]["cottage"]]
SEGMENTS = {k: tuple(v) for k, v in _clean(CFG["segments"]).items()}
DEFAULT_SEGMENTS = list(CFG["default_segments"])
COTTAGE_SEGMENTS = set(CFG["cottage_segments"])
VERTICAL_HINT = dict(CFG["vertical_search_hint"])
ROLE_POINTS = {k: [tuple(x) for x in v] for k, v in _clean(CFG["role_points"]).items()}
