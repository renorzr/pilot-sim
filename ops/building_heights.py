"""Validate imported heights before they become rendered/physical obstacles.

These are import limits for this scenery pipeline, not assertions about a real
building. Invalid tags fall back to the existing deterministic neighbourhood
estimate; a long digit string is never guessed to mean its last two digits.
"""
import math

MAX_HEIGHT_METRES = 700
MAX_BUILDING_LEVELS = 200
METRES_PER_LEVEL = 3.1
MIN_MODEL_HEIGHT = 3


def _number(value, maximum, first_token=False):
    try:
        text = str(value).strip()
        number = float(text.split()[0] if first_token else text)
    except (ValueError, IndexError, TypeError, OverflowError):
        return None
    if not math.isfinite(number) or not 0 <= number <= maximum:
        return None
    return number


def building_height(tags, fallback):
    """Return (metres, source): measured=0, levels=1, estimated=2.

    Zero retains the existing minimal model for below-ground/zero-level source
    features. Only impossible/nonfinite values lose their trusted source status.
    """
    height = _number(tags.get('height'), MAX_HEIGHT_METRES, first_token=True)
    if height is not None:
        return max(MIN_MODEL_HEIGHT, height), 0
    levels = _number(tags.get('building:levels'), MAX_BUILDING_LEVELS)
    if levels is not None:
        return max(MIN_MODEL_HEIGHT, levels * METRES_PER_LEVEL), 1
    height = fallback()
    if not math.isfinite(height) or not MIN_MODEL_HEIGHT <= height <= MAX_HEIGHT_METRES:
        raise ValueError('Invalid estimated building height')
    return height, 2
