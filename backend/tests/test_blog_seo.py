import unittest
from blog_article_media import archive_photo

class BlogArchiveTests(unittest.TestCase):
    def test_archive_has_license_and_not_presented_as_live(self):
        archive = archive_photo([{"name":"Arsenal"}])
        self.assertIn("Archives", archive["caption"])
        self.assertIn("CC BY-SA", archive["license"])
        self.assertIsNone(archive_photo([{"name":"Arsenal"},{"name":"Liverpool"}]))
