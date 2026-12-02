"""Home page suggestions: titles similar to the films and shows the user rated highly.

The suggestions come from TMDB's "recommendations" of up to four recent favourites (score 8+, or the
best-rated ones when there are none). Titles the user already tracks are left out. The result is kept for
six hours per user, and the home page loads it after the page itself, so it never slows the page down.
"""

import logging
import random

from django.core.cache import cache
from django.utils import timezone

from app.models import MediaTypes, Movie, Sources, TV
from app.providers import tmdb
from app.templatetags.app_tags import media_url

logger = logging.getLogger(__name__)

CACHE_SECONDS = 6 * 3600
SEEDS = 4
LIMIT = 12


def cache_key(user):
    return f"efe-oneriler-{user.pk}"


def _favourites(user):
    """Recent favourites: [(media_type, media_id, title)], newest first."""
    picks = []
    for model, kind in ((Movie, MediaTypes.MOVIE.value), (TV, MediaTypes.TV.value)):
        rows = (
            model.objects.filter(user=user, item__source=Sources.TMDB.value, score__isnull=False)
            .select_related("item")
            .order_by("-score", "-created_at")[:40]
        )
        for media in rows:
            when = media.end_date or media.created_at
            picks.append((float(media.score), when, kind, media.item.media_id, media.item.title))
    if not picks:
        return []
    best = [p for p in picks if p[0] >= 8] or sorted(picks, key=lambda p: -p[0])[:SEEDS * 2]
    best.sort(key=lambda p: p[1] or timezone.now(), reverse=True)
    return [(kind, media_id, title) for _, _, kind, media_id, title in best[:SEEDS]]


def _tracked(user):
    ids = set()
    for model in (Movie, TV):
        ids.update(
            (m.item.media_type, str(m.item.media_id))
            for m in model.objects.filter(user=user).select_related("item").only("item__media_type", "item__media_id")
        )
    return ids


def build(user):
    """[{title, image, url, reason}] for the home page bar (may be empty)."""
    favourites = _favourites(user)
    if not favourites:
        return []
    tracked = _tracked(user)
    seen, per_seed = set(), []
    for kind, media_id, title in favourites:
        try:
            metadata = tmdb.movie(media_id) if kind == MediaTypes.MOVIE.value else tmdb.tv(media_id)
        except Exception:  # noqa: BLE001 - one failing title must not empty the bar
            logger.warning("Could not load recommendations for %s %s", kind, media_id)
            continue
        found = []
        for rec in (metadata.get("related") or {}).get("recommendations") or []:
            key = (rec.get("media_type"), str(rec.get("media_id")))
            if key in tracked or key in seen or not rec.get("image") or "none.svg" in rec.get("image", ""):
                continue
            seen.add(key)
            found.append({
                "title": rec["title"],
                "image": rec["image"],
                "url": media_url(rec),
                "kind": "Film" if kind == MediaTypes.MOVIE.value else "Dizi",
                "reason": f"{title} sevdiysen",
            })
        per_seed.append(found[:6])
    # Take turns between the favourites, so the bar is not all about one title.
    result = []
    while len(result) < LIMIT and any(per_seed):
        for group in per_seed:
            if group and len(result) < LIMIT:
                result.append(group.pop(0))
    return result


def cached(user, refresh=False):
    key = cache_key(user)
    if not refresh:
        data = cache.get(key)
        if data is not None:
            return data
    data = build(user)
    cache.set(key, data, CACHE_SECONDS)
    return data


def shuffled(user):
    """The cached suggestions in a new order (the "another set" button)."""
    data = list(cached(user))
    random.shuffle(data)
    return data
