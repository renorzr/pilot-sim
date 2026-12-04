import pathlib
import sys
import unittest
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from building_heights import building_height


class BuildingHeights(unittest.TestCase):
    def test_concatenated_floor_digits_do_not_create_a_700_metre_tower(self):
        self.assertEqual(building_height({'building:levels': '1235678911121415'}, lambda: 42.5), (42.5, 2))

    def test_valid_landmark_heights_take_precedence(self):
        for height in [632, 492, 468, 420.5]:
            with self.subTest(height=height):
                self.assertEqual(building_height({'height': str(height), 'building:levels': '1235678911121415'}, lambda: self.fail('Unexpected estimate')), (height, 0))

    def test_invalid_height_can_use_valid_levels(self):
        for height in ['99999999', 'nan', 'inf', '-25', 'not known']:
            with self.subTest(height=height):
                self.assertEqual(building_height({'height': height, 'building:levels': '15'}, lambda: self.fail('Unexpected estimate')), (46.5, 1))

    def test_invalid_levels_revert_to_estimate(self):
        for levels in ['nan', 'inf', '-2', '9999999999999999999999', '1;2;3']:
            with self.subTest(levels=levels):
                self.assertEqual(building_height({'building:levels': levels}, lambda: 23), (23, 2))

    def test_zero_level_underground_features_stay_small(self):
        self.assertEqual(building_height({'building:levels': '0', 'location': 'underground'}, lambda: self.fail('Unexpected estimate')), (3, 1))
        self.assertEqual(building_height({'height': '0', 'building:levels': '11'}, lambda: self.fail('Unexpected estimate')), (3, 0))

    def test_existing_whitespace_and_fractional_levels(self):
        self.assertEqual(building_height({'height': '45 m'}, lambda: self.fail('Unexpected estimate')), (45, 0))
        self.assertEqual(building_height({'building:levels': ' 3.5 '}, lambda: self.fail('Unexpected estimate')), (10.85, 1))

    def test_broken_fallback_is_rejected(self):
        for value in [float('nan'), float('inf'), -1, 1000]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                building_height({}, lambda: value)


if __name__ == '__main__':
    unittest.main()
