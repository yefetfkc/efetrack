from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse

from app.models import Movie, Status
from efe import score_history
from efe.tests.helpers import make_movie


class ScoreHistoryTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username="efe", password="pw")
        self.client.force_login(self.user)
        self.movie = make_movie(self.user, "550", status=Status.COMPLETED.value, title="Dövüş Kulübü")

    def rate(self, media, score):
        media.score = score
        media.save()

    def test_changes_are_kept_in_order(self):
        self.rate(self.movie, 6)
        self.movie.notes = "x"
        self.movie.save()  # a save without a score change adds nothing
        self.rate(self.movie, 8)
        found = score_history.points(self.movie)
        self.assertEqual([p["text"] for p in found], ["6", "8"])
        self.assertEqual([p["label"] for p in found], ["İlk puan", "Puan değişti"])

    def test_rewatch_is_labelled_per_watch(self):
        self.rate(self.movie, 6)
        again = Movie.objects.create(item=self.movie.item, user=self.user, status=Status.COMPLETED.value)
        self.rate(again, 9)
        found = score_history.points(again)
        self.assertEqual([(p["label"], p["text"]) for p in found], [("1. izleyiş", "6"), ("2. izleyiş", "9")])

    def test_view_is_empty_until_the_score_changes(self):
        url = reverse("efe_score_history", args=["movie", self.movie.id])
        self.rate(self.movie, 7)
        self.assertEqual(self.client.get(url).content, b"")
        self.rate(self.movie, 9.5)
        html = self.client.get(url).content.decode()
        self.assertIn("7 → 9,5", html)

    def test_other_users_entry_is_not_found(self):
        other = get_user_model().objects.create_user(username="baska", password="pw")
        theirs = make_movie(other, "551", status=Status.COMPLETED.value)
        url = reverse("efe_score_history", args=["movie", theirs.id])
        self.assertEqual(self.client.get(url).status_code, 404)
