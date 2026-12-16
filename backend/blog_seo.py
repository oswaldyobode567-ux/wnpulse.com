"""Sitemap for original, publicly published WNPulse editorial pages."""
from datetime import datetime, timezone
from urllib.parse import quote
from xml.etree import ElementTree as ET

ORIGIN = "https://www.wnpulse.com"
NS = "http://www.sitemaps.org/schemas/sitemap/0.9"

def render_blog_sitemap(rows):
    root = ET.Element("urlset", xmlns=NS)
    for row in rows:
        slug = row.get("slug")
        if not isinstance(slug, str) or not slug or row.get("auto_generated") or row.get("kind") == "news_link":
            continue
        node = ET.SubElement(root, "url")
        ET.SubElement(node, "loc").text = ORIGIN + "/blog/" + quote(slug, safe="")
        try:
            stamp = row.get("updated_at") or row.get("published_at")
            date = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
            ET.SubElement(node, "lastmod").text = date.date().isoformat()
        except (AttributeError, TypeError, ValueError):
            pass
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)

async def blog_sitemap(db):
    now = datetime.now(timezone.utc).isoformat()
    query = {"status": "published", "published_at": {"$ne": None, "$lte": now},
             "kind": {"$ne": "news_link"}, "auto_generated": {"$ne": True}}
    projection = {"slug": 1, "published_at": 1, "updated_at": 1, "kind": 1, "auto_generated": 1}
    rows = await db.blog_posts.find(query, projection).limit(45000).to_list(length=45000)
    return render_blog_sitemap(rows)
