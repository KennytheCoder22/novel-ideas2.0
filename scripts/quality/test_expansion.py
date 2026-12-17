import unittest

from expansion import additions, plans


class ExpansionTests(unittest.TestCase):
    def test_all_keyword_positions_and_variants_are_protected(self):
        keyword = [str(i) for i in range(15)] + ["The Hunger Games"]
        self.assertEqual(additions(keyword, ["14", "The Hunger Games / BOOK 1", "New", "NEW", "Two", "Three", "Four"]),
                         ["New", "Two", "Three"])
        self.assertEqual(additions(keyword, ["New"], 0), [])

    def test_band_scope_and_supplement_without_literal_overlap(self):
        key = "history/T1"
        data = dict(sourceHash="test", providerKeys=[], provider=[], sessions={key: dict(
            band="Teens", votes=[dict(title="Film", action="like", tags=["whodunit"])])},
            books=[dict(title="First", synopsis="A whodunit", band="Teens"),
                   dict(title="Second", synopsis="The killer among them.", band="Teens"),
                   dict(title="Third", synopsis="The killer among them.", band="Adults")])
        trial = plans(data, {})["study"][key]
        self.assertEqual(trial["keyword"], ["First"])
        self.assertEqual(trial["extra"], ["Second"])
        self.assertEqual(plans(data, {}, "keyword")["study"][key]["extra"], [])
