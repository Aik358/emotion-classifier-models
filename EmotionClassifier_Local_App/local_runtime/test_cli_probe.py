"""Unit tests for dependency-version checks used by the Windows initializer."""
import unittest

from .cli_probe import _version_satisfies


class VersionProbeTests(unittest.TestCase):
    def test_exact_version(self):
        self.assertTrue(_version_satisfies("4.57.6", "==4.57.6"))
        self.assertFalse(_version_satisfies("4.57.5", "==4.57.6"))

    def test_bounded_versions_and_local_builds(self):
        self.assertTrue(_version_satisfies("2.11.0+cu128", ">=2.11,<3"))
        self.assertTrue(_version_satisfies("1.8.0.post1", ">=1.8,<1.9"))
        self.assertFalse(_version_satisfies("1.9.0", ">=1.8,<1.9"))
        self.assertFalse(_version_satisfies("1.7.9", ">=1.8,<1.9"))

    def test_non_release_versions_do_not_match(self):
        self.assertFalse(_version_satisfies("1.8.0rc1", ">=1.8,<1.9"))
        self.assertFalse(_version_satisfies("not-a-version", "==1.0"))


if __name__ == "__main__":
    unittest.main()
