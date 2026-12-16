import os
import sys
import unittest
from unittest.mock import AsyncMock, patch
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from fastapi import HTTPException
import sports_community as community

class CommunityTests(unittest.IsolatedAsyncioTestCase):
    def test_reject_contacts_links_unknown_sports(self):
        for sport, message in [('football','https://bad.example link'),('football','Mail me at a@b.com'),('football','Call +12345678901'),('bad','A sports discussion')]:
            with self.assertRaises(HTTPException):
                community.validate_content(community.TopicInput(sport=sport,title='Discussion',body=message))
    def test_public_projection_never_exposes_user_or_database_key(self):
        row={k:'x' for k in ('id','sport','title','body','parent','created_at','alias','status','_id','author_id','email')}
        public=community.public_row(row,'x')
        self.assertTrue(public['mine'])
        self.assertFalse(any(k in public for k in ('_id','author_id','email')))
    async def test_member_cannot_moderate_or_read_queue(self):
        with patch.object(community,'account',AsyncMock(return_value=(None,{'id':'x','is_admin':False}))):
            with self.assertRaises(HTTPException) as exc:
                await community.moderate('a'*32,community.ModerationInput(decision='approved'),{})
            self.assertEqual(exc.exception.status_code,403)
            with self.assertRaises(HTTPException) as exc:
                await community.topics(queue=True,payload={})
            self.assertEqual(exc.exception.status_code,403)
    async def test_post_starts_pending(self):
        collection=AsyncMock()
        from types import SimpleNamespace
        with patch.object(community,'account',AsyncMock(return_value=(SimpleNamespace(sports_discussions=collection),{'id':'u'}))):
            result=await community.submit(community.TopicInput(sport='football',title='Analyse football',body='Discussion sur le match.'),{})
        self.assertEqual(result['item']['status'],'pending')
        self.assertEqual(collection.insert_one.await_args.args[0]['status'],'pending')
        self.assertNotIn('author_id',result['item'])

if __name__=='__main__': unittest.main()
