import type { FastifyInstance } from "fastify";

import { HttpError, notFound } from "../lib/errors";
import { parseInput, photoIdSchema } from "../lib/validation";
import { toPublicPhoto } from "../photos/mapping";
import type { PhotoRepository } from "../photos/types";
import type { LocalImageStore } from "../storage/local";

/** Public photos come from the configured database. */
export function registerPhotoRoutes(
  app: FastifyInstance,
  photos: PhotoRepository | null,
  store: LocalImageStore
) {
  app.get("/api/photos", async (request, reply) => {
    if (!photos) return [];
    try {
      const result = (await photos.list()).map((row) => toPublicPhoto(row, store));
      reply.header("x-snapshot-data-source", "database");
      return result;
    } catch (error) {
      request.log.warn({ error }, "Photo database unavailable");
      throw new HttpError(503, "PHOTOS_UNAVAILABLE", "Photos are temporarily unavailable");
    }
  });

  app.get("/api/photos/:id", async (request) => {
    const { id } = parseInput(photoIdSchema, request.params);
    if (!photos) throw notFound("Photo not found");
    let row;
    try {
      row = await photos.get(id);
    } catch (error) {
      request.log.warn({ error }, "Photo database unavailable");
      throw new HttpError(503, "PHOTOS_UNAVAILABLE", "Photos are temporarily unavailable");
    }
    // Hidden photos are indistinguishable from missing ones.
    if (!row || row.visibility !== "public") throw notFound("Photo not found");
    return toPublicPhoto(row, store);
  });
}
