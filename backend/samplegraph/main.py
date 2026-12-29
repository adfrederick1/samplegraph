"""FastAPI application entrypoint."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from samplegraph.config import SAMPLEGRAPH_DB_PATH
from samplegraph.database import Database
from samplegraph.ingest import IngestService
from samplegraph.routes import router


@asynccontextmanager
async def lifespan(app: FastAPI):
    db = Database(SAMPLEGRAPH_DB_PATH)
    db.create_tables()
    app.state.db = db
    ingest = IngestService(db)
    if ingest.needs_sync():
        ingest.sync_from_splice()
    yield


app = FastAPI(title="SampleGraph", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)
