-- Photo tones: each image's colours on a coarse grid, so the site can pick readable ink over a photo
-- without reading its pixels. Existing images are measured by the server after it starts.
ALTER TABLE "Photo" ADD COLUMN     "tones" TEXT;

ALTER TABLE "PhotoVersion" ADD COLUMN     "tones" TEXT;
