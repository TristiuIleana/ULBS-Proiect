CREATE TABLE "staff_calendar_subscriptions" (
    "staff_id" UUID NOT NULL,
    "token" TEXT NOT NULL,

    CONSTRAINT "staff_calendar_subscriptions_pkey" PRIMARY KEY ("staff_id"),
    CONSTRAINT "staff_calendar_subscriptions_token_key" UNIQUE ("token"),
    CONSTRAINT "staff_calendar_subscriptions_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
