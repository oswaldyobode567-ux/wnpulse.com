import base64
import math
import unittest
from pathlib import Path
from fastapi import FastAPI, Header, HTTPException
from fastapi.testclient import TestClient
from ticket_gallery import install_ticket_gallery
try:
    from mongomock_motor import AsyncMongoMockClient
except ImportError:
    AsyncMongoMockClient = None


def gallery_app():
    app = FastAPI()

    def auth(authorization: str = Header("")):
        if not authorization:
            raise HTTPException(401)
        return authorization.split()[-1]

    async def admin(uid):
        if uid != "staff":
            raise HTTPException(403)
        return {"id": uid}

    install_ticket_gallery(app, AsyncMongoMockClient().test, auth, admin)
    return app


PUBLIC = "/api/ticket-gallery"
ADMIN = "/api/admin/ticket-gallery"
STAFF = {"Authorization": "Bearer staff"}


@unittest.skipUnless(AsyncMongoMockClient, "Install mongomock-motor")
class Gallery(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(gallery_app())

    def items(self, manage=False):
        response = self.client.get(ADMIN if manage else PUBLIC, headers=STAFF if manage else {})
        return response.json()["items"]

    def post(self, row, action, **data):
        return self.client.post(ADMIN+"/"+row["id"], headers=STAFF, json={
            "action": action, "version": row["version"], **data})

    def test_records(self):
        self.assertEqual(len(self.items()), 6)
        for row in self.items():
            self.assertNotIn("version", row)
            self.assertEqual(row["count"], len(row["legs"]))
            self.assertEqual(round(math.prod(leg[4] for leg in row["legs"]), 2), row["odds"])
            self.assertEqual(round(row["stake"]*row["odds"]), row["payout"])
            for _, _, score, yes, _ in row["legs"]:
                self.assertEqual(all(map(int, score.split("–"))), yes)

    def test_moderation(self):
        self.assertEqual(self.client.get(ADMIN).status_code, 401)
        self.assertEqual(self.client.get(ADMIN, headers={"Authorization":"other"}).status_code, 403)
        rows = self.items(True)
        self.assertEqual(len(rows), 8)
        for row in rows[-2:]:
            self.assertEqual(self.post(row, "publish", checked=True).status_code, 422)
        self.assertEqual(self.post(rows[3], "feature").status_code, 200)
        self.assertEqual(self.items()[0]["id"], rows[3]["id"])
        self.assertEqual(self.post(rows[3], "hide").status_code, 409)
        self.assertEqual(self.post(self.items(True)[0], "hide").status_code, 200)
        self.assertEqual(len(self.items()), 5)

    def test_upload_lifecycle(self):
        image = Path(__file__).resolve().parents[2]/"frontend/public/wnpulse-hero-thumb.webp"
        data = dict(count=3, odds=5, checked=True, image="bad")
        new = {"id":"new", "version":"0"}
        self.assertEqual(self.post(new, "upload", **data).status_code, 422)
        data["image"] = base64.b64encode(image.read_bytes()).decode()
        self.assertEqual(self.post(new, "upload", **data).status_code, 200)
        draft = self.items(True)[0]
        path = "/"+draft["id"]+"/"+draft["image_id"]+"/photo"
        self.assertEqual(self.client.get(PUBLIC+path).status_code, 404)
        self.assertEqual(self.client.get(ADMIN+path, headers=STAFF).status_code, 200)
        self.assertEqual(self.post(draft, "publish").status_code, 422)
        self.assertEqual(self.post(draft, "publish", checked=True).status_code, 200)
        self.assertEqual(self.client.get(PUBLIC+path).headers["content-type"], "image/webp")
        self.assertEqual(len(self.items()), 7)
        self.assertEqual(self.post(self.items(True)[0], "remove").status_code, 200)
        self.assertEqual(self.client.get(PUBLIC+path).status_code, 404)
        self.assertEqual(len(self.items(True)), 8)
