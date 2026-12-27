"""Trim the carrier phrase after the continuing intonation, keeping both digits together."""
def trim_take(samples, item):
    peaks = [max(map(abs, samples[i:i+120])) for i in range(0, len(samples), 120)]
    active = [i for i, peak in enumerate(peaks) if peak > 550]
    begin, end = active[0], active[-1]
    if item['intonation'] == 'continue':
        gaps = [(b-a, a, b) for a,b in zip(active, active[1:]) if 37 <= a-begin <= 190]
        gap, end, resume = max(gaps)
        if gap < 10 or active[-1]-resume < 70:
            raise RuntimeError('Uncertain carrier boundary')
    if not 35 <= end-begin <= 215:
        raise RuntimeError('Uncertain length')
    start = max(0, begin-5)*120
    stop = min(len(samples), (end+6)*120)
    result = samples[start:stop]
    for i in range(120):
        result[i] = round(result[i]*i/120)
        result[-i-1] = round(result[-i-1]*i/120)
    return result
