"""Score history: how the user's score for a title changed over time ("ilk izleyişte 6, ikincide 9").

Nothing new is stored. Every save of a media entry already leaves a historical record (django-simple-history,
score included), and each rewatch is an entry of its own. This walks those records in date order and keeps
the moments the score changed.
"""

from decimal import Decimal


def _fmt(value):
    value = Decimal(value).normalize()
    text = format(value, "f")
    return text.replace(".", ",")


def points(media):
    """[{date, score, text, label}] for every score the user gave this title, oldest first."""
    entries = list(type(media).objects.filter(user=media.user, item=media.item).order_by("created_at", "id"))
    many = len(entries) > 1
    result = []
    last = None
    for number, entry in enumerate(entries, start=1):
        first_in_entry = True
        for record in entry.history.order_by("history_date", "history_id").only("score", "history_date"):
            if record.score is None or record.score == last:
                continue
            if first_in_entry and many:
                label = f"{number}. izleyiş"
            elif first_in_entry or last is None:
                label = "İlk puan"
            else:
                label = "Puan değişti"
            result.append({"date": record.history_date, "score": record.score, "text": _fmt(record.score), "label": label})
            last = record.score
            first_in_entry = False
    return result
