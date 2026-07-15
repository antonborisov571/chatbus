CREATE TABLE IF NOT EXISTS "Message" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL,
    "seq" BIGINT NOT NULL,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Message_roomId_seq_key" ON "Message"("roomId", "seq");

CREATE INDEX IF NOT EXISTS "Message_roomId_sentAt_idx" ON "Message"("roomId", "sentAt");
