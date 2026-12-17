import unittest

from compare_discovery import evaluate
from discovery import Index, concepts, evidence, identity, passages


def book(title, synopsis, band="Teens"):
    return dict(band=band, title=title, synopsis=synopsis)


def vote(title, *tags, action="like"):
    return dict(title=title, action=action, tags=list(tags))


class DiscoveryTests(unittest.TestCase):
    def setUp(self):
        self.records = [
            book("The Lodge", "Six visitors are snowed in. The killer among them has the key."),
            book("At Sea", "Climb aboard the boat."),
            book("Liftoff", "The astronaut repairs a moon base."),
            book("Other collection", "The killer among the guests escapes.", "YVHS Teens"),
        ]
        self.index = Index(self.records, "Teens")

    def test_no_shared_word_required(self):
        ranks = self.index.search([vote("A movie", "whodunit")])
        self.assertFalse(ranks["keyword"])
        self.assertEqual(ranks["hybrid"], ["the lodge"])
        self.assertEqual(ranks["semantic"], ["the lodge"])

    def test_same_teen_age_does_not_mix_collections(self):
        self.assertNotIn("other collection", self.index.ids)
        self.assertEqual(Index(self.records, "YVHS Teens").ids, ["other collection"])
        with self.assertRaises(ValueError):
            Index(self.records, "Adults")

    def test_no_duplicate_or_order_weight(self):
        shuffled = Index(list(reversed(self.records)) + self.records[:1], "Teens")
        self.assertEqual(shuffled.digest, self.index.digest)
        signals = [vote("A", "boat"), vote("B", "space")]
        self.assertEqual(self.index.search(signals), shuffled.search(signals[::-1]))

    def test_skip_does_not_block_or_vote(self):
        signals = [vote("A", "astronaut")]
        self.assertEqual(self.index.search(signals), self.index.search(
            signals + [vote("Liftoff", "astronaut", action="skip")]))

    def test_contested_traits_and_distinct_votes(self):
        a = vote("A", "detective", "detective", "whodunit")
        b = vote("B", "investigation", action="dislike")
        self.assertEqual(evidence([a, a, b])[2]["deduction"], 0)
        self.assertEqual(evidence([a, a])[1]["detective"], 1)

    def test_no_positive_evidence(self):
        for signals in [[], [vote("A", "boat", action="dislike")],
                        [vote("A", "astronaut", action="skip")]]:
            self.assertFalse(any(self.index.search(signals).values()))

    def test_rated_work_exclusion_preserves_distinct_sequel(self):
        self.assertEqual(identity("The Lodge / BOOK 1"), identity("The Lodge"))
        index = Index(self.records + [book("Lodge Revisited", "A detective returns.")], "Teens")
        for action in ("like", "dislike"):
            ranks = index.search([vote("A", "detective"), vote("The Lodge", action=action)])
            self.assertIn("lodge revisited", ranks["hybrid"])
            self.assertTrue(all("the lodge" not in hits for hits in ranks.values()))

    def test_keywords_and_negation(self):
        self.assertEqual(list(passages("A boat. Keywords: detective, crime, murder")), ["A boat."])
        self.assertFalse(concepts("No detective is involved.", 1))
        self.assertFalse(list(passages("For fans of mysteries.")))

    def test_expansion_preserves_keyword_prefix_without_repeats(self):
        records = [book(str(i), "An astronaut repairs a rocket.") for i in range(16)]
        ranks = Index(records, "Teens").search([vote("A", "astronaut")])
        self.assertEqual(ranks["expanded"][:10], ranks["keyword"][:10])
        self.assertEqual(len(set(ranks["expanded"])), 13)

    def test_unjudged_is_distinct_from_weak_and_labels_do_not_drive_search(self):
        session = dict(band="Teens", votes=[vote("A", "space", "whodunit")],
                       judgments=[["The Lodge", "S"]])
        data = dict(sessions={"id": session}, books=self.records)
        first = evaluate(data)
        session["judgments"][0][1] = "W"
        second = evaluate(data)
        self.assertEqual(first["totals"]["hybridUnknown@10"], 1)
        self.assertEqual(first["totals"]["hybridWeak@10"], 0)
        self.assertEqual(second["totals"]["hybridWeak@10"], 1)
        for method in ("hybrid", "semantic", "keyword", "expanded"):
            titles = lambda result: [x[0] for x in result["rows"]["id"][method]]
            self.assertEqual(titles(first), titles(second))


if __name__ == "__main__":
    unittest.main()
