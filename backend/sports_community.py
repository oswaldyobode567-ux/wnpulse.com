"""Moderated sports discussions, isolated from prediction engine and official records."""
from datetime import datetime, timezone
from hashlib import sha256
import re
from uuid import uuid4
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError
from auth import get_current_user_payload

router = APIRouter(prefix='/api/community', tags=['community'])
SPORTS = {'football','basketball','tennis','hockey','volleyball','american_football','baseball','other'}

class TopicInput(BaseModel):
    sport: str
    title: str = Field(default='', max_length=120)
    body: str = Field(min_length=10, max_length=1200)
    parent: str = Field(default='', max_length=32)

class ModerationInput(BaseModel):
    decision: str

async def account(payload):
    from server import _get_user_from_payload, db
    user = await _get_user_from_payload(payload)
    if not user or not user.get('id'):
        raise HTTPException(401, 'Authentication required')
    return db, user

def clean(value):
    return ' '.join(value.split())

def validate_content(body):
    sport, title, message = body.sport, clean(body.title), clean(body.body)
    if sport not in SPORTS or len(message) < 10 or (not body.parent and len(title) < 5):
        raise HTTPException(422, 'Invalid discussion')
    if re.search(r'https?://|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?\d[\s().-]*){8,}', title+' '+message, re.I):
        raise HTTPException(422, 'Links and personal contact details are not allowed')
    if body.parent and not re.fullmatch(r'[0-9a-f]{32}', body.parent):
        raise HTTPException(422, 'Invalid topic')
    return sport, title, message

def public_row(row, owner=None):
    # Never expose user IDs, database keys, contact details or account names.
    return {**{k: row[k] for k in ('id','sport','title','body','parent','created_at','alias','status')},
            'mine': owner is not None and row.get('author_id') == owner}

@router.get('/topics')
async def topics(sport: str = 'all', parent: str = '', queue: bool = False, payload: dict = Depends(get_current_user_payload)):
    db, user = await account(payload)
    if sport != 'all' and sport not in SPORTS:
        raise HTTPException(422, 'Invalid sport')
    if queue and not user.get('is_admin'):
        raise HTTPException(403, 'Administrator only')
    query = {'status': 'pending' if queue else 'approved'}
    if not queue:
        if parent and (not re.fullmatch(r'[0-9a-f]{32}', parent) or not await db.sports_discussions.find_one({'id':parent,'parent':'','status':'approved'})):
            raise HTTPException(404, 'Topic not found')
        query['parent'] = parent
    if sport != 'all': query['sport'] = sport
    rows = await db.sports_discussions.find(query).sort('created_at', -1).limit(50).to_list(50)
    return {'items': [public_row(r,user['id']) for r in rows]}

@router.post('/topics', status_code=201)
async def submit(body: TopicInput, payload: dict = Depends(get_current_user_payload)):
    db, user = await account(payload)
    sport, title, message = validate_content(body)
    if body.parent:
        parent = await db.sports_discussions.find_one({'id':body.parent,'parent':'','status':'approved'})
        if not parent or parent['sport'] != sport: raise HTTPException(404, 'Topic not found')
    now = datetime.now(timezone.utc)
    # One atomic submission per UTC minute per account; existing _id index enforces it.
    author = str(user['id']); opaque = sha256(('wnpulse-community:'+author).encode()).hexdigest()
    row = {'_id':opaque+':'+str(int(now.timestamp())//60),'id':uuid4().hex,'author_id':user['id'],
           'alias':'Membre '+opaque[:8].upper(),'sport':sport,'title':title if not body.parent else '',
           'body':message,'parent':body.parent,'created_at':now.isoformat(),'status':'pending'}
    try:
        await db.sports_discussions.insert_one(row)
    except DuplicateKeyError:
        raise HTTPException(429, 'Please wait before posting again')
    return {'item':public_row(row,user['id'])}

@router.post('/topics/{topic_id}/moderate')
async def moderate(topic_id: str, body: ModerationInput, payload: dict = Depends(get_current_user_payload)):
    db, user = await account(payload)
    if not user.get('is_admin'): raise HTTPException(403, 'Administrator only')
    if body.decision not in {'approved','rejected'} or not re.fullmatch(r'[0-9a-f]{32}', topic_id):
        raise HTTPException(422, 'Invalid decision')
    result = await db.sports_discussions.update_one({'id':topic_id,'status':'pending'}, {'$set':{'status':body.decision,'moderated_at':datetime.now(timezone.utc).isoformat()}})
    if not result.matched_count: raise HTTPException(404, 'Pending message not found')
    return {'ok':True}

@router.delete('/topics/{topic_id}')
async def remove(topic_id: str, payload: dict = Depends(get_current_user_payload)):
    db,user=await account(payload)
    query={'id':topic_id,'status':{'$in':['pending','approved']}}
    if not user.get('is_admin'): query['author_id']=user['id']
    result=await db.sports_discussions.update_one(query, {'$set':{'status':'rejected','body':'','title':''}})
    if not result.matched_count: raise HTTPException(404,'Message not found')
    return {'ok':True}
