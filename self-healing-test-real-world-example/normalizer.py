from typing import Dict, Any, List


def normalize_tags(raw: Dict[str, Any]) -> Dict[str, Any]:

    tags: List[str] = raw["tags"]

    cleaned: List[str] = []
    for item in tags:
        value = str(item).strip().lower().replace(" ", "-")
        if value:
            cleaned.append(value)

    return {
        "tags": cleaned,
        "original_count": len(tags),
        "cleaned_count": len(cleaned),
    }
