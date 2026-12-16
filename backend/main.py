from server import app
from community_catalogue import router as community_router

app.include_router(community_router)

from sports_community import router as sports_community_router
app.include_router(sports_community_router)
