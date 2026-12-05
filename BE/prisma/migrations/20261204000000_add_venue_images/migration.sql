CREATE TABLE "VenueImage" (
    "id" TEXT NOT NULL,
    "venueId" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "content" BYTEA NOT NULL,

    CONSTRAINT "VenueImage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "VenueImage_venueId_idx" ON "VenueImage"("venueId");

ALTER TABLE "VenueImage" ADD CONSTRAINT "VenueImage_venueId_fkey"
    FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE CASCADE ON UPDATE CASCADE;
