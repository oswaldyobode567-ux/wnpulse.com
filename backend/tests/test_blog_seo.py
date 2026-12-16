import unittest
from xml.etree import ElementTree as ET
from blog_seo import render_blog_sitemap
from blog_article_media import archive_photo

class BlogSeoTests(unittest.TestCase):
    def test_only_editorial_pages_and_escaped_urls(self):
        rows = [{"slug":"guide sportif", "updated_at":"2026-12-16T00:00:00+00:00"},
                {"slug":"news", "kind":"news_link"},
                {"slug":"automatic", "auto_generated":True}]
        root = ET.fromstring(render_blog_sitemap(rows))
        ns = {"s":"http://www.sitemaps.org/schemas/sitemap/0.9"}
        self.assertEqual([x.text for x in root.findall(".//s:loc", ns)], ["https://www.wnpulse.com/blog/guide%20sportif"])
        self.assertEqual(root.find(".//s:lastmod", ns).text, "2026-12-16")

    def test_archive_has_license_and_not_presented_as_live(self):
        archive = archive_photo([{"name":"Arsenal"}])
        self.assertIn("Archives", archive["caption"])
        self.assertIn("CC BY-SA", archive["license"])
        self.assertIsNone(archive_photo([{"name":"Arsenal"},{"name":"Liverpool"}]))
