CREATE TABLE "DealMerchantImage" (
    "dealId" TEXT NOT NULL,
    "nextAttemptAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "outcome" TEXT,
    "productUrl" TEXT,
    "originalTitle" TEXT,
    "originalImage" TEXT,
    "imageUrl" TEXT,
    "listingTitle" TEXT,
    "validUntil" TIMESTAMP(3),

    CONSTRAINT "DealMerchantImage_pkey" PRIMARY KEY ("dealId"),
    CONSTRAINT "DealMerchantImage_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "DealMerchantImage_nextAttemptAt_idx" ON "DealMerchantImage"("nextAttemptAt");
